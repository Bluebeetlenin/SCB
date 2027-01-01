// E-readers, TVs and consoles: the right look is chosen, and everything can be reached without a mouse.
// Run: node scripts/local-test/screens-modes.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper'); const s=require('./serve'); const fs=require('fs'), path=require('path');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const ROOT=path.resolve(__dirname,'../..');
(async()=>{
// Syntax that browsers from before 2020 can't read stops a whole file from loading.
const files=[]; (function walk(d){ for(const f of fs.readdirSync(d,{withFileTypes:true})) f.isDirectory()?walk(path.join(d,f.name)):/\.js$/.test(f.name)&&files.push(path.join(d,f.name)); })(path.join(ROOT,'js'));
const modern=files.flatMap(f=>fs.readFileSync(f,'utf8').split('\n').map((l,i)=>[l,i+1]).filter(([l])=>/[\w)\]]\?\.[A-Za-z_$[(]|[\w)\]] ?\?\? ?[\w('"[]|\(\?<[=!]|(\|\||&&|\?\?)=/.test(l.replace(/^\s*(\/\/|\*).*/,''))).map(([,n])=>path.basename(f)+':'+n));
ok(!modern.length,'no syntax that older TVs and e-readers can\'t read '+modern.slice(0,5).join(', '));
ok(!/(^|[;{\s"'])inset:/m.test(fs.readdirSync(path.join(ROOT,'css')).map(f=>fs.readFileSync(path.join(ROOT,'css',f),'utf8')).join('\n')),'no "inset" in the styles: older browsers ignore it, and dialogs then cover nothing');

const b=await chromium.launch();
const UAS={
 'Mozilla/5.0 (X11; U; Linux armv7l like Android; en-us) AppleWebKit/531.2+ (KHTML, like Gecko) Version/5.0 Safari/533.2+ Kindle/3.0+':'eink',
 'Mozilla/5.0 (Linux; Android 11; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/120 like Chrome/120 Safari/537.36':'',
 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) 76.0.3809.146/6.0 TV Safari/537.36':'tv',
 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.5359.211 Safari/537.36 WebAppManager':'tv',
 'Mozilla/5.0 (Linux; Android 9; AFTMM) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112 like Chrome/112 Safari/537.36':'tv',
 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36 Edge/44':'tv',
 'Mozilla/5.0 (PlayStation; PlayStation 5/9.00) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16 Safari/605.1.15':'tv',
 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36':'',
 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17 Mobile/15E148 Safari/604.1':'',
 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36':''};
const src=fs.readFileSync(path.join(ROOT,'js/ui/screens.js'),'utf8'), wrong=[];
await Promise.all(Object.entries(UAS).map(async([ua,want])=>{ const c=await b.newContext({userAgent:ua}), q=await c.newPage(); await q.setContent('<meta name=viewport content="width=device-width">'); await q.evaluate(src); const got=await q.evaluate(()=>['eink','tv'].filter(m=>document.documentElement.classList.contains('scb-'+m)).join()); if(got!==want) wrong.push(got+' for '+ua.slice(0,70)); await c.close(); }));
ok(!wrong.length,'ten devices get the right look '+wrong.join(' | '));
{ const c=await b.newContext(), q=await c.newPage(); await q.setContent('<p>x</p>'); await q.evaluate(src); await q.evaluate(()=>window.dispatchEvent(new Event('load'))); ok(await q.evaluate(()=>/too old/.test(document.body.innerText)),'a browser that can\'t run the app is told so, not left on a blank page'); await c.close(); }

const {p,errs}=await openApp(b,{viewport:{width:1280,height:720}});
ok(await p.evaluate(()=>{ document.body.focus(); return !/scb-(tv|eink|moving)/.test(document.documentElement.className); }),'an ordinary computer looks and works as before');
await p.keyboard.press('ArrowDown'); ok(await p.evaluate(()=>document.activeElement===document.body),'and its arrow keys are left alone');
await p.evaluate(()=>{ scbSetScreen('tv'); [...document.querySelectorAll('.sb-item')].find(x=>/Bob/.test(x.textContent)).click(); }); await p.waitForTimeout(600);

// Everything a mouse can press must be reachable with the four arrows, from wherever you start.
const reach=(where)=>p.evaluate(async where=>{
  const box=where?document.querySelector(where):document.body, key=k=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
  const all=[...box.querySelectorAll('button,a[href],input,select,textarea,.sb-item')].filter(e=>{ const r=e.getBoundingClientRect(); if(r.width<8||r.height<8||e.disabled||e.closest('#scb-toast')) return false; const x=r.left+r.width/2,y=r.top+r.height/2; if(x<0||y<0||x>innerWidth||y>innerHeight) return false; const h=document.elementFromPoint(x,y); return h&&(h===e||e.contains(h)); });
  document.activeElement.blur(); key('ArrowDown'); const seen=new Set([document.activeElement]), todo=[document.activeElement]; const t=Date.now();
  while(todo.length&&Date.now()-t<15000){ const el=todo.pop(); for(const k of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']){ el.focus({preventScroll:true}); if(el.setSelectionRange) try{ el.setSelectionRange(0,0); }catch(e){} key(k); const n=document.activeElement; if(n!==document.body&&!seen.has(n)){ seen.add(n); todo.push(n); } } }
  return {all:all.length,missed:all.filter(e=>!seen.has(e)).map(e=>(e.id||e.getAttribute('aria-label')||e.textContent.trim().slice(0,20)||e.className)),ms:Date.now()-t,presses:seen.size*4};
},where);
let r=await reach(''); ok(r.all>20&&!r.missed.length,'chat screen: all '+r.all+' controls can be reached '+r.missed.join(', '));
ok(r.ms/r.presses<30,'one press takes '+(r.ms/r.presses).toFixed(1)+' ms');
await p.evaluate(()=>showSettings()); await p.waitForTimeout(400); r=await reach(''); ok(r.all>15&&!r.missed.length,'settings: all '+r.all+' controls can be reached '+r.missed.join(', '));
await p.evaluate(()=>openModal('add-modal')); await p.waitForTimeout(300); r=await reach('.overlay.visible'); ok(r.all>1&&!r.missed.length,'a dialog: all '+r.all+' controls '+r.missed.join(', '));
ok(await p.evaluate(()=>!!document.activeElement.closest('.overlay.visible')),'and the highlight stays inside it');
await p.evaluate(()=>{ document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'GoBack',bubbles:true,cancelable:true})); }); ok(await p.evaluate(()=>!document.querySelector('.overlay.visible')),'Back closes the dialog');

// Typing
await p.evaluate(()=>{ [...document.querySelectorAll('.sb-item')].find(x=>/Bob/.test(x.textContent)).click(); }); await p.waitForTimeout(400);
r=await p.evaluate(()=>{ const t=document.querySelector('#chat-panel textarea'); t.focus(); t.value='hello'; t.setSelectionRange(3,3); return true; });
await p.keyboard.press('ArrowLeft'); ok(await p.evaluate(()=>document.activeElement.tagName==='TEXTAREA'&&document.activeElement.selectionStart===2),'in a text box the arrows move the cursor');
await p.keyboard.press('Home'); await p.keyboard.press('ArrowLeft'); ok(await p.evaluate(()=>document.activeElement.tagName!=='TEXTAREA'),'and leave it at the end');

// Controller
await p.evaluate(()=>{ scbSetScreen('normal'); document.activeElement.blur(); window.__pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false}))}; navigator.getGamepads=()=>[window.__pad]; window.dispatchEvent(new Event('gamepadconnected')); });
const tap=async n=>{ await p.evaluate(n=>{ __pad.buttons[n].pressed=true; },n); await p.waitForTimeout(90); await p.evaluate(n=>{ __pad.buttons[n].pressed=false; },n); await p.waitForTimeout(60); };
await tap(13); ok(await p.evaluate(()=>document.activeElement!==document.body&&document.documentElement.classList.contains('scb-moving')),'a controller works on any computer, with a highlight');
await p.evaluate(()=>{ window.__n=0; const x=document.createElement('button'); x.id='padtest'; x.style.cssText='position:fixed;left:50%;top:50%;width:90px;height:40px;z-index:9'; x.onclick=()=>__n++; document.body.appendChild(x); x.focus(); });
await tap(0); ok(await p.evaluate(()=>__n)===1,'A presses once'); await p.evaluate(()=>padtest.remove());
await p.evaluate(()=>{ document.querySelector('.msg-row[data-msg-id]').setAttribute('tabindex','-1'); document.querySelector('.msg-row[data-msg-id]').focus(); }); await tap(0); await p.waitForTimeout(150);
ok(await p.evaluate(()=>document.getElementById('ctx-menu').getBoundingClientRect().width>0),'choosing a message opens its actions'); await tap(13);
ok(await p.evaluate(()=>!!document.activeElement.closest('#ctx-menu')),'down moves into them'); await tap(1); ok(await p.evaluate(()=>!document.getElementById('ctx-menu').getBoundingClientRect().width),'B closes them');

// E-ink
await p.evaluate(()=>{ window.__pad.connected=false; scbSetScreen('eink'); }); await p.waitForTimeout(300);
r=await p.evaluate(()=>({run:document.getAnimations().filter(a=>a.playState==='running').length,grey:[...document.querySelectorAll('.bubble,.sb-item-name')].filter(e=>getComputedStyle(e).color!=='rgb(0, 0, 0)').length,wide:document.documentElement.scrollWidth>innerWidth}));
ok(!r.run&&!r.grey&&!r.wide,'e-reader: black text, nothing moves '+JSON.stringify(r));
ok(await p.evaluate(()=>localStorage.getItem('scb_screen')==='eink'&&(scbSetScreen('auto'),localStorage.getItem('scb_screen')===null)),'the choice is remembered, and Automatic forgets it');
// The word filter works without look-behind, which stopped older Safari from drawing messages.
ok(await p.evaluate(()=>{ const w=BAD_WORDS[0]; return filterBadWords('a '+w+' '+w+', class')==='a '+'#'.repeat(w.length)+' '+'#'.repeat(w.length)+', class'; }),'the word filter still catches two in a row and leaves ordinary words');
ok(!errs.length,'no script errors '+(errs[0]||''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
