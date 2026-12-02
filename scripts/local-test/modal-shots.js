// Dev tool: screenshots every modal in the app. Usage: node scripts/local-test/modal-shots.js <outDir> [desktop|mobile|both]
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs'), path=require('path');
const out=process.argv[2]; const mode=process.argv[3]||'both'; const scheme=process.argv[4]||'light'; const CONSENT=process.argv[5]||'scb_cookie_consent'; if(!out){ console.error('usage: modal-shots.js <outDir>'); process.exit(1); }
fs.mkdirSync(out,{recursive:true});
(async()=>{
const b=await chromium.launch();
for(const [name,vp,scale] of [['desktop',{width:1280,height:800},1],['mobile',{width:390,height:844},2]]){
  if(mode!=='both'&&mode!==name) continue;
  const ctx=await b.newContext({viewport:vp,deviceScaleFactor:scale,colorScheme:scheme}); const p=await ctx.newPage(); await p.addInitScript(k=>{ try{ localStorage.setItem(k,'accepted'); }catch(e){} },CONSENT);
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2500);
  const ids=await p.evaluate(()=>[...document.querySelectorAll('.overlay')].map(e=>e.id).filter(Boolean));
  console.log(name,ids.length,'modals');
  for(const id of ids){
    await p.evaluate(id=>{ document.querySelectorAll('.overlay.visible').forEach(e=>e.classList.remove('visible')); try{ openModal(id); }catch(e){ const el=document.getElementById(id); el.classList.add('visible'); } },id);
    await p.waitForTimeout(350);
    const box=await p.evaluate(id=>{ const m=document.querySelector('#'+CSS.escape(id)+' .modal'); if(!m) return null; const r=m.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; },id);
    if(!box||box.w<5){ continue; }
    await p.screenshot({path:path.join(out,`${name}__${id}.png`),clip:{x:Math.max(0,box.x-6),y:Math.max(0,box.y-6),width:Math.min(vp.width,box.w+12),height:Math.min(vp.height,box.h+12)}});
  }
  await ctx.close();
}
await b.close();
})();
