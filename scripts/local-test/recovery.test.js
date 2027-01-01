// The screens for getting back in without a two-factor code. The server's side is tested in
// worker/test/account-recovery.test.mjs; here its answers are faked.
// Run: node scripts/local-test/recovery.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m,x)=>{console.log((c?'  PASS ':'  FAIL ')+m+(c||x===undefined?'':' -> '+JSON.stringify(x))); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b,{seed:{'users/1111':{number:1111,name:'Alice',email:'a@x.com',emailVerified:true,totpEnabled:true,lastSeen:Date.now()}}});
const text=()=>p.evaluate(()=>{const m=document.getElementById('recover-2fa-modal'); return m&&m.classList.contains('visible')?m.innerText:'';});
const press=async l=>{ await p.click('#recover-2fa-modal button:has-text("'+l+'")'); await p.waitForTimeout(250); };
const fill=(id,v)=>p.fill('#recover-2fa-'+id,v);
// answers: route -> [status, body] or a function of the sent body
const answer=map=>p.evaluate(m=>{ window.__ans=Object.assign(window.__ans||{},m); },map);
await p.evaluate(()=>{
  window.__sent=[]; window.__ans={};
  const real=window.fetch; window.fetch=async(u,o)=>{
    const m=/workers\.dev\/(recovery\/\w+|admin\/recovery|account\/email|send-otp|hash-params)$/.exec(String(u)); if(!m||m[1]==='recovery/questions') return real(u,o);
    const body=JSON.parse(o.body); window.__sent.push([m[1],body]);
    if(m[1]==='hash-params') return new Response('{}',{status:200});
    const a=window.__ans[m[1]+(body.send?':send':body.begin?':begin':'')]||[404,{}]; return new Response(JSON.stringify(a[1]),{status:a[0]});
  };
  window._warnIfBreachedPassword=async()=>true;
});
const sent=r=>p.evaluate(r=>window.__sent.filter(x=>x[0]===r).map(x=>x[1]).pop(),r);
const day=86400000, now=Date.now(), state=x=>({at:now,readyAt:now+7*day,expiresAt:now+37*day,byEmail:true,known:true,deviceUsed:false,deviceOk:false,needOwner:false,ownerOk:false,waited:false,go:false,...x});
const toCode=()=>p.evaluate(()=>{ pending2fa={user:{number:1111},pwdToStore:'',needRecord:true}; _loginRawPwd='old-password'; openModal('setup-modal'); showAuthView('login-2fa-view'); });

console.log('asking');
await toCode(); ok(await p.isVisible('#login-2fa-other'),'the code screen has a way on for someone with neither');
await p.click('#login-2fa-other'); await p.waitForTimeout(300);
let t=await text(); ok(/Ask to get back in/.test(t)&&/Sign in with a passkey/.test(t)&&/Back to sign in/.test(t),'it offers a request, a passkey and the way back',t);
await p.evaluate(()=>localStorage.setItem('scb_device_mark_1111','m'.repeat(64)));
await answer({'recovery/start':[403,{reason:'none'}]}); await press('Ask to get back in'); t=await text();
ok(/can't be recovered/.test(t)&&/not even the owner/.test(t),'an account with no way back is told so plainly',t);
await press('Close'); await p.click('#login-2fa-other'); await answer({'recovery/start':[200,{ok:true,days:14,owner:true,email:'a***@x.com',open:false}]}); await press('Ask to get back in'); t=await text();
ok(/14 days/.test(t)&&/owner of SoCloudyBro has to agree/.test(t)&&/passkeys are removed/.test(t),'what it takes and what it does is said before anything starts',t);
const s1=await sent('recovery/start'); ok(s1.password==='old-password'&&s1.deviceMark==='m'.repeat(64)&&!s1.begin,'the password and the device\'s mark are sent, and nothing is started yet');
await answer({'recovery/start:send':[200,{ok:true,challenge:'ch',email:'a***@x.com'}],'recovery/start:begin':[403,{reason:'code'}]}); await press('Email me a code'); await fill('code','111111'); await press('Start the request');
ok(/wrong or has expired/.test(await text()),'a wrong emailed code is explained');
await answer({'recovery/start:begin':[200,{ok:true,key:'k'.repeat(64),state:state({needOwner:true})}]}); await fill('code','222222'); await press('Start the request'); t=await text();
ok(/Your request is open/.test(t)&&/Ready on/.test(t)&&/owner still has to agree/.test(t),'the waiting screen says when and what is missing',t);
ok(await p.evaluate(()=>localStorage.getItem('scb_recovery_1111')==='k'.repeat(64)),'this device keeps the key to the request');

console.log('coming back');
await press('Close'); await p.click('#login-2fa-other'); await p.waitForTimeout(200);
await answer({'recovery/state':[200,{ok:true,state:state({waited:true,deviceUsed:true,needOwner:true})}]}); await press('See my request'); t=await text();
ok(/hasn't approved this/.test(t)&&/If it was stolen, the owner decides/.test(t),'a silent signed-in device is explained',t);
await press('Close'); await p.click('#login-2fa-other'); await answer({'recovery/state':[502,{}]}); await press('See my request');
ok(/didn't answer/.test(await text())&&await p.evaluate(()=>!!localStorage.getItem('scb_recovery_1111')),'a server that does not answer never throws the key away');
await answer({'recovery/state':[200,{ok:true,state:state({waited:true,go:true})}],'recovery/code':[200,{ok:true,challenge:'c2',email:'a***@x.com'}],'recovery/setup':[200,{ok:true,secret:'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'}]});
await press('See my request'); await press('Continue'); await fill('code','333333'); await press('Continue'); t=await text();
ok(/New password and authenticator/.test(t)&&await p.inputValue('#recover-2fa-secret')==='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567','the last step gives the new setup key');
await fill('totp','444444'); await fill('new','old-password'); await fill('again','old-password'); await press('Finish'); ok(/haven't used here before/.test(await text()),'the old password is not taken again');
await fill('new','new-password'); await fill('again','other'); await press('Finish'); ok(/do not match/.test(await text()),'a typing mistake is caught');

console.log('finishing');
const codes=Array.from({length:10},(_,i)=>'ABCD-234'+(i%8+2)+'');
await answer({'recovery/finish':[200,{ok:true,token:'x.'+Buffer.from(JSON.stringify({uid:'u1111',claims:{number:'1111'}})).toString('base64')+'.y',backupCodes:codes,deviceMark:'d'.repeat(64)}]});
await p.evaluate(()=>{ window.__order=[]; localStorage.removeItem('cc_e2e_priv_1111');
  _restoreE2EKeyFromCloud=async pw=>{ __order.push('open:'+pw); localStorage.setItem('cc_e2e_priv_1111','{}'); return true; };
  _syncE2EKeyToCloud=async pw=>{ __order.push('lock:'+pw); };
  finishLogin=async(u,h)=>{ __order.push('in:'+u.number+':'+h.slice(0,3)+':'+_loginRawPwd); }; });
await fill('again','new-password'); await press('Finish'); await p.waitForTimeout(1500);
ok(JSON.stringify(await p.evaluate(()=>__order))===JSON.stringify(['open:old-password','lock:new-password','in:1111:v3$:new-password']),'the message key is opened with the old password and locked with the new one before signing in',await p.evaluate(()=>__order));
const f=await sent('recovery/finish'); ok(f.newPwdHash.startsWith('v3$')&&!JSON.stringify(f).includes('new-password')&&f.totpCode==='444444','the new password leaves the device only as a hash');
ok(await p.evaluate(()=>document.getElementById('backup-codes-modal').classList.contains('visible')&&document.querySelectorAll('#backup-codes-list .backup-code').length===10),'the new backup codes are shown');
ok(await p.evaluate(()=>!localStorage.getItem('scb_recovery_1111')&&localStorage.getItem('scb_device_mark_1111')==='d'.repeat(64)),'the used key is gone and the new device mark kept');
await p.evaluate(()=>closeBackupCodes());

console.log('on a device that is still signed in');
await p.evaluate(()=>{ me.totpEnabled=true; document.querySelectorAll('.overlay.visible').forEach(o=>closeModal(o.id)); });
const mine={ok:true,open:true,at:now,readyAt:now+7*day,from:'GB',approved:false,emailAt:1,codes:5};
await answer({'recovery/mine':[200,mine],'recovery/stop':[200,{ok:true,frozen:false}]}); await p.evaluate(()=>checkRecoveryRequests()); await p.waitForTimeout(300); t=await text();
ok(/Someone asked to get into your account/.test(t)&&/GB/.test(t),'it is told',t);
await press('This wasn\'t me'); t=await text(); ok(/request is stopped/.test(t)&&/Sign out and back in/.test(t),'stopping works at once, blocking needs a fresh sign-in',t);
await answer({'recovery/stop':[200,{ok:true,frozen:true}],'recovery/mine':[200,{...mine,open:false}]}); await press('Close'); await p.evaluate(()=>checkRecoveryRequests()); await p.waitForTimeout(300);
ok(await p.evaluate(()=>document.getElementById('recover-account-modal').classList.contains('visible')&&!localStorage.getItem('scb_recovery_block')),'after signing in again the block is set and a new password asked for');
await p.evaluate(()=>{ me.mustChangePassword=false; closeModal('recover-account-modal'); });
await answer({'recovery/mine':[200,mine],'recovery/approve':[200,{ok:true}]}); await p.evaluate(()=>checkRecoveryRequests()); await p.waitForTimeout(300); await press('It was me'); ok(!(await text())&&!!(await sent('recovery/approve')),'the real person can approve');

await p.setDefaultTimeout(5000);
console.log('making sure there is a way back');
await answer({'recovery/mine':[200,{ok:true,open:false,emailAt:null,codes:3}]}); await p.evaluate(()=>checkRecoveryRequests()); await p.waitForTimeout(300);
ok(/can't get back in yet/.test(await p.evaluate(()=>(document.getElementById('recovery-banner')||{}).innerText||'')),'two-factor without a confirmed email shows a reminder');
await p.evaluate(()=>{ me.totpEnabled=false; openTotpSetup(); }); await p.waitForTimeout(400); ok(/Confirm your email/.test(await text())&&await p.evaluate(()=>!document.getElementById('totp-setup-modal').classList.contains('visible')),'turning two-factor on asks for a confirmed email first');
await answer({'send-otp':[200,{challenge:'e1'}],'account/email':[200,{ok:true,email:'a@x.com',proved:true}],'recovery/mine':[200,{ok:true,open:false,emailAt:5,codes:0}]}); await fill('email','a@x.com'); await press('Email me a code'); await fill('code','555555'); await press('Confirm'); await p.waitForTimeout(400);
ok(await p.evaluate(()=>document.getElementById('totp-setup-modal').classList.contains('visible')),'then goes on with the setup');
await p.evaluate(async()=>{ verifyTotpCode=async()=>true; document.getElementById('totp-confirm-code').value='123456'; await confirmTotpSetup(); }); await p.waitForTimeout(300);
ok(await p.evaluate(()=>!me.totpEnabled&&document.getElementById('backup-codes-modal').classList.contains('visible')),'it is not on until the backup codes are saved');
await p.click('[data-act=backupCodesDone]'); await p.waitForTimeout(900); ok(await p.evaluate(()=>me.totpEnabled===true&&__fake.get('/users/1111/totpEnabled')===true),'"I saved them" turns it on');

console.log('admin');
ok(await p.evaluate(()=>!document.getElementById('admin-reset-mfa')),'resetting an account can no longer switch off its two-factor');
await answer({'admin/recovery':[200,{ok:true,list:[{number:5001,id:'i',...state({known:false,needOwner:true,deviceUsed:true})},{number:5002,id:'j',...state()}]}]});
const rows=await p.evaluate(async()=>{ const d=document.createElement('div'); d.id='admin-recovery-list'; document.body.appendChild(d); await renderAdminRecovery(); return [...d.children].map(r=>r.innerText); });
ok(rows.length===2&&/#5001/.test(rows[0])&&/has not approved/.test(rows[0])&&/Agree/.test(rows[0])&&!/Agree/.test(rows[1]),'the owner sees each request, and can only agree where it counts',rows);
await answer({'admin/recovery':[200,{ok:true,list:[],stopped:[{number:5003,id:'s',at:now,stoppedAt:now,from:'GB',byEmail:true,known:true}]}]});
await p.evaluate(()=>{ window.confirm=()=>true; devKeyAllow=async()=>true; });
const st=await p.evaluate(async()=>{ await renderAdminRecovery(); const d=document.getElementById('admin-recovery-list'); const t=d.innerText; d.querySelector('button').click(); await new Promise(r=>setTimeout(r,300)); return t; });
ok(/#5003/.test(st)&&/stopped/.test(st)&&/Sign out all devices/.test(st)&&!/Agree/.test(st),'a stopped request is shown with one choice',st);
ok(await p.evaluate(()=>window.__sent.some(x=>x[0]==='admin/recovery'&&x[1].number===5003&&x[1].id==='s'&&x[1].signOut===true&&x[1].approve===undefined)),'the button asks the server to sign the devices out');
await answer({'recovery/state':[404,{reason:'gone',stopped:true}]});
await p.evaluate(()=>{ localStorage.setItem('scb_recovery_1111','k'.repeat(64)); _rec={number:1111}; return _recLook(); }); t=await text(); ok(/was stopped/.test(t)&&/stolen/.test(t)&&/Ask to get back in/.test(t),'the person who asked is told what to do',t);
ok(await p.evaluate(()=>!!localStorage.getItem('scb_recovery_1111')),'and can look again later');
await answer({'recovery/state':[404,{reason:'gone',stopped:true,signedOut:true}]}); await p.evaluate(()=>_recLook()); t=await text(); ok(/signed out every device/.test(t),'and is told when the devices are signed out',t);
ok(errs.length===0,'no script errors',errs);
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})().catch(e=>{ console.log('  FAIL stopped: '+e.message.split('\n')[0]); process.exit(1); });
