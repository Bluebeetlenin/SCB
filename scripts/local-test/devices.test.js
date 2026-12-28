// Tests the private sign-in history. Run: node scripts/local-test/devices.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
const dev=(label,t)=>({label,os:'Windows',firstSeen:t,lastSeen:t,sessions:{a:{at:t}}});
async function fresh(flag,seed){
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000); p.errs=errs;
  await p.evaluate(()=>{ window.devKeyAllow=async()=>true; }); // the developer key has its own test (dev-key)
  await p.evaluate(async([flag,seed])=>{
    __fake.seed(seed);
    await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y');
    window.me={number:1111,name:'Alice'}; _featureFlagsCache={private_devices:flag};
    window.showToast=()=>{}; __fake.reset();
  },[flag,seed]);
  return p;
}
const base=(extra={})=>({
  'users/1111':{number:1111,name:'Alice',bio:'hi',email:'a@x.com',devices:{devOLD:dev('Chrome on Windows',1000)},revokedDeviceMeta:[{id:'devGONE',at:Date.now()}],revokedDeviceIds:['devGONE'],...extra},
  'users/2222':{number:2222,name:'Bob',bio:'b',devices:{devBOB:dev('Safari on iOS',2000)}} });
const own=p=>p.evaluate(()=>({pub:__fake.get('users/1111'),priv:__fake.get('users_private/1111'),bob:__fake.get('users/2222')}));
const changeBio=p=>p.evaluate(async()=>{ const us=await getUsers(); us.find(u=>u.number===1111).bio='changed'; await saveUsers(us); });

console.log('flag off (unchanged)');
let p=await fresh(false,base()); await changeBio(p); let r=await own(p);
ok(r.pub.bio==='changed'&&r.pub.devices&&r.pub.devices.devOLD,'devices stay on the shared record');
ok(!r.priv||!r.priv.devices,'nothing is written to the owner-only area');

console.log('flag on: the history moves on the first save');
p=await fresh(true,base()); await changeBio(p); r=await own(p);
ok(r.pub.bio==='changed','the change itself is saved');
ok(r.pub.devices===undefined&&r.pub.revokedDeviceMeta===undefined&&r.pub.revokedDeviceIds===undefined,'devices and sign-out records are gone from the shared record');
ok(r.priv.devices&&r.priv.devices.devOLD&&r.priv.devices.devOLD.label==='Chrome on Windows','the device list is in the owner-only area');
ok(r.priv.revokedDeviceMeta&&r.priv.revokedDeviceMeta[0].id==='devGONE','the remote sign-out records moved too');
ok(r.bob.devices&&r.bob.devices.devBOB,'another account\'s record is not touched');
ok(r.pub.name==='Alice'&&r.pub.email==='a@x.com','the rest of the record is intact');

console.log('flag on: the app still sees the history');
r=await p.evaluate(async()=>{ const us=await getUsers(); const u=us.find(x=>x.number===1111); return {devs:Object.keys(u.devices||{}),revoked:u.revokedDeviceIds}; });
ok(r.devs.join()==='devOLD'&&r.revoked.join()==='devGONE','reading merges the private copy back onto the own record');
const list=await p.evaluate(async()=>{ await getUsers(); let host=document.getElementById('sessions-list'); if(!host){ host=document.createElement('div'); host.id='sessions-list'; document.body.appendChild(host); } renderSessionsList(); return host.innerText||host.textContent; });
ok(/Chrome on Windows/.test(list),'the sessions list in Settings still shows the device');
r=await p.evaluate(async()=>{ const us=await getUsers(); const u=us.find(x=>x.number===1111); u.devices.devNEW=dev2(); function dev2(){return {label:'Firefox on Linux',os:'Linux',firstSeen:5,lastSeen:5,sessions:{}};} await saveUsers(us); return {priv:Object.keys(__fake.get('users_private/1111/devices')),pub:__fake.get('users/1111/devices')}; });
ok(r.priv.sort().join()==='devNEW,devOLD'&&r.pub===null,'a new device is added to the private list and never to the shared record');
r=await p.evaluate(async()=>{ const us=await getUsers(); const u=us.find(x=>x.number===1111); const out=upsertSession(u); return out; });
ok(r===false,'this device is not treated as signed out');
r=await p.evaluate(async()=>{ const us=await getUsers(); const u=us.find(x=>x.number===1111); const keep=deviceId; deviceId='devGONE'; const out=upsertSession(u); deviceId=keep; return out; });
ok(r===true,'a device that was signed out remotely is still recognised (read from the private copy)');

console.log('the direct whole-record writes');
p=await fresh(true,base()); r=await p.evaluate(async()=>{ const us=await getUsers(); const u=us.find(x=>x.number===1111); u.devices.devX=dev3(); function dev3(){return {label:'X',os:'X',firstSeen:1,lastSeen:1,sessions:{}};} await _persistOwnRecord(u); return {pub:__fake.get('users/1111'),priv:__fake.get('users_private/1111/devices')}; });
ok(r.pub.devices===undefined&&r.priv.devX,'the other save path splits it the same way');

console.log('if something goes wrong, nothing is lost');
p=await fresh(true,base()); await p.evaluate(()=>{ __fake.denyWrite.push(/^\/users_private\/1111/); }); await changeBio(p); r=await own(p);
ok(r.pub.bio==='changed'&&r.pub.devices&&r.pub.devices.devOLD,'private write refused: the whole record is saved as before, devices kept');
p=await fresh(true,{...base({devices:undefined,revokedDeviceMeta:undefined,revokedDeviceIds:undefined}),'users_private/1111':{pwd:'v3$keep',devices:{devSAFE:dev('Safe device',9)}}});
await p.evaluate(()=>{ __fake.deny.push(/^\/users_private\/1111/); }); await changeBio(p); r=await own(p);
ok(r.pub.bio==='changed'&&r.priv.devices.devSAFE&&r.priv.pwd==='v3$keep','private read refused: the private history is not overwritten or erased');
ok(r.pub.devices===undefined,'and nothing is added to the shared record');
p=await fresh(true,{...base({devices:undefined,revokedDeviceMeta:undefined,revokedDeviceIds:undefined}),'users_private/1111':{devices:{devP:dev('Private one',7)}}});
r=await p.evaluate(async()=>{ const us=await getUsers(); return Object.keys(us.find(x=>x.number===1111).devices||{}); });
ok(r.join()==='devP','private copy wins when the shared record has none');
p=await fresh(true,{...base(),'users_private/1111':{devices:{devP:dev('Private wins',7)}}});
r=await p.evaluate(async()=>{ const us=await getUsers(); return Object.keys(us.find(x=>x.number===1111).devices||{}); });
ok(r.join()==='devP','private copy wins over a leftover shared copy');

console.log('signing out and deleting');
p=await fresh(true,{...base(),'users_private/1111':{devices:{devOLD:dev('Chrome on Windows',1000)}}});
r=await p.evaluate(async()=>{ const us=await getUsers(); const u=us.find(x=>x.number===1111); u.devices={}; await saveUsers(us); return {priv:__fake.get('users_private/1111/devices'),pub:__fake.get('users/1111/devices')}; });
ok(r.priv===null&&r.pub===null,'clearing the list clears it in the owner-only area too');

console.log('owner tool');
const toolSeed={...base(),'users/3333':{number:3333,name:'Cy'},'users_private/2222':{devices:{devKEEP:dev('Already private',5)}}};
p=await fresh(false,toolSeed); await p.evaluate(()=>{ me.number=2015; window.__t=[]; window.showToast=(a,b2)=>__t.push(a+' | '+b2); window.confirm=()=>true; }); await p.evaluate(()=>adminMoveDeviceHistory());
ok(await p.evaluate(()=>!!__fake.get('users/1111/devices')&&__t.some(x=>/Turn the flag/.test(x))),'refuses while the flag is off');
p=await fresh(true,toolSeed); await p.evaluate(()=>{ me.number=2015; window.__t=[]; window.showToast=(a,b2)=>__t.push(a+' | '+b2); window.confirm=(m)=>{window.__m=m;return true;}; }); await p.evaluate(()=>adminMoveDeviceHistory());
r=await p.evaluate(()=>({m:__m,pa:__fake.get('users/1111'),va:__fake.get('users_private/1111'),pb:__fake.get('users/2222'),vb:__fake.get('users_private/2222'),c:__fake.get('users/3333'),t:__t.join(' / ')}));
ok(/2 accounts/.test(r.m)&&/old version/.test(r.m),'the confirmation says how many and warns about old app versions: '+r.m.slice(0,70));
ok(r.pa.devices===undefined&&r.pa.revokedDeviceMeta===undefined&&r.va.devices.devOLD&&r.va.revokedDeviceMeta[0].id==='devGONE','1111: history moved and removed from the shared record');
ok(r.pb.devices===undefined&&r.vb.devices.devKEEP&&!r.vb.devices.devBOB,'2222: an existing private list is not overwritten');
ok(r.pa.name==='Alice'&&r.c.name==='Cy','the rest of each record is untouched');
ok(/Device history moved/.test(r.t),'it reports what it did');
p=await fresh(true,toolSeed); await p.evaluate(()=>{ window.__t=[]; window.showToast=(a,b2)=>__t.push(a+' | '+b2); window.confirm=()=>true; }); await p.evaluate(()=>adminMoveDeviceHistory());
ok(await p.evaluate(()=>!!__fake.get('users/1111/devices')),'an ordinary user cannot run it');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
