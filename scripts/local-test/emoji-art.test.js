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
  // Drawn emoji still move, whichever of the two scripts gets there first.
  const fun=fs.readFileSync(path.join(root,'js/chat/fun-emoji.js'),'utf8');
  for(const artFirst of [true,false]){
    const q=await b.newPage();
    await q.setContent('<body><div id="messages-wrap"></div></body>');
    for(const code of artFirst?[js,fun]:[fun,js]) await q.addScriptTag({content:code});
    await q.evaluate(()=>{document.getElementById('messages-wrap').innerHTML='<div class="bubble">party 🎉 ❤️ ✅</div>';});
    await q.waitForTimeout(100);
    const m=await q.evaluate(()=>{
      const moving=()=>[...document.querySelectorAll('.bubble .fx-emoji')];
      const on=moving().length, drawn=document.querySelectorAll('.bubble scb-e').length;
      toggleEmojiMotion(false);
      const off=moving().length, kept=document.querySelectorAll('.bubble scb-e').length;
      toggleEmojiMotion(true);
      return {on,drawn,off,kept,again:moving().length,text:document.querySelector('.bubble').textContent};
    });
    const order=artFirst?'drawn first':'wrapped first';
    ok(m.drawn===3&&m.on===2,'drawn emoji still move ('+order+') '+JSON.stringify(m));
    ok(m.off===0&&m.kept===3&&m.again===2&&m.text==='party 🎉 ❤️ ✅','the switch stops them and keeps the drawings ('+order+')');
    await q.close();
  }
  await b.close();
  console.log(failed?failed+' FAILED':'all passed');process.exit(failed?1:0);
})();
