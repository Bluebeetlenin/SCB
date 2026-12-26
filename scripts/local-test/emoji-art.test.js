// Our own emoji drawings: every listed one exists, none can run code, and the
// swap keeps the real character in the page.
const fs=require('fs'),path=require('path');const root=path.join(__dirname,'..','..');
let failed=0;const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m);if(!c)failed++;};
const js=fs.readFileSync(path.join(root,'js/ui/emoji-art.js'),'utf8');
const listed=js.match(/SCB_EMOJI_ART=new Set\('([^']+)'/)[1].split(' ');
const files=fs.readdirSync(path.join(root,'emoji'));
ok(listed.length>300&&listed.every(c=>files.includes(c+'.svg'))&&files.length===listed.length,'list and files match ('+listed.length+')');
const bad=/<(script|foreignObject|image|iframe|a|style|animate|set)\b|\son[a-z]+\s*=|(href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!#)|<!ENTITY|javascript:/i;
const unsafe=files.filter(f=>{const s=fs.readFileSync(path.join(root,'emoji',f),'utf8');return bad.test(s)||!s.startsWith('<svg')||!s.includes('xmlns=');});
ok(!unsafe.length,'no drawing can run code or load anything '+unsafe.slice(0,5).join(' '));
(async()=>{
  const {chromium}=require('playwright');const b=await chromium.launch(),p=await b.newPage();
  await p.setContent('<body><button id="b">Hi 🔥 there</button><textarea id="t">🔥</textarea><p id="u">🫥</p></body>');
  await p.addScriptTag({content:js});
  await p.evaluate(()=>{const d=document.createElement('div');d.id='late';d.textContent='ok ❤️‍🔥 ✅';document.body.appendChild(d);});
  await p.waitForTimeout(50);
  const r=await p.evaluate(()=>({b:document.querySelectorAll('#b scb-e').length,bt:document.getElementById('b').textContent,
    t:document.getElementById('t').children.length,u:document.querySelectorAll('#u scb-e').length,
    late:document.querySelectorAll('#late scb-e').length,lt:document.getElementById('late').textContent}));
  ok(r.b===1&&r.bt==='Hi 🔥 there','text on the page is drawn and reads the same');
  ok(r.late===2&&r.lt==='ok ❤️‍🔥 ✅','text added later is drawn, joined emoji included');
  ok(r.t===0,'typing boxes are left alone');
  ok(r.u===0,'an emoji we have not drawn is left alone');
  await b.close();
  console.log(failed?failed+' FAILED':'all passed');process.exit(failed?1:0);
})();
