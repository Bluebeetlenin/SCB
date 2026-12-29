// The name hover card also works on names in the chat list. Run: node scripts/local-test/hover-names.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const p=await (await b.newContext({viewport:{width:1280,height:800}})).newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
await p.evaluate(async()=>{ const n=Date.now(); window.showToast=()=>{};
  __fake.seed({'users/1111':{number:1111,name:'Alice',lastSeen:n},'users/2222':{number:2222,name:'Bob Builder',bio:'I build things',lastSeen:n},
   'conversations/dm_1111_2222':{key:'dm_1111_2222',type:'dm',participants:[1111,2222],memberSet:{1111:true,2222:true},messages:{m0:{sender:2222,from:2222,text:'hi',time:n-5000,id:'m0'},m1:{sender:1111,from:1111,text:'yo',time:n-4000,id:'m1'}}}});
  await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y'); window.me={number:1111,name:'Alice',emailVerified:true,birthdate:'1995-05-05'};
  document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display=''; try{launched=false}catch(e){} await launch(); });
await p.waitForTimeout(2500);
await p.evaluate(()=>{ document.querySelectorAll('.overlay.visible').forEach(o=>o.classList.remove('visible')); document.querySelectorAll('.tbr-dismiss').forEach(x=>x.click()); const t=document.getElementById('toast'); if(t) t.style.display='none'; renderSidebar(); });
await p.waitForTimeout(1500);
const name=await p.$('.sb-item-name[data-hover-user="2222"]');
ok(!!name,'the chat list name carries data-hover-user');
const bb=await name.boundingBox(); const px=bb.x+Math.min(20,bb.width/2), py=bb.y+bb.height/2;
await p.mouse.move(px-3,py); await p.mouse.move(px,py); await p.waitForFunction(()=>{const e=document.getElementById('user-hover-card');return e&&e.classList.contains('visible')},null,{timeout:3000}).catch(()=>{});
const card=await p.evaluate(()=>{ const e=document.getElementById('user-hover-card'); if(!e||!e.classList.contains('visible')) return null; const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,t:e.innerText}; });
ok(!!card&&/Bob/.test(card.t),'hovering the name shows that person\'s card');
ok(!!card&&Math.abs(card.x-px)<120&&Math.abs(card.y-py)<120,'the card appears at the pointer '+JSON.stringify(card&&{x:Math.round(card.x),y:Math.round(card.y)})+' vs '+Math.round(px)+','+Math.round(py));
await p.mouse.move(900,700); await p.waitForTimeout(700);
ok(await p.evaluate(()=>!document.getElementById('user-hover-card').classList.contains('visible')),'it closes when the pointer leaves');
ok(await p.evaluate(()=>!document.querySelector('.sb-item-name[data-hover-user="1111"]')),'no card on your own name');
ok(errs.length===0,'no page errors '+errs.join(';'));
await b.close(); console.log(failed?failed+' FAILED':'all passed'); process.exit(failed?1:0);
})();
