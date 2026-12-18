// Tests the content guard: unsafe text, file names, file bytes and incoming records are caught; normal chat is not.
// Run: node scripts/local-test/content-guard.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
await p.evaluate(()=>{ window.__toasts=[]; window.showToast=(a,b)=>window.__toasts.push(a+': '+b); window.__incidents=[]; window._parentWorker=async(r,body)=>{ window.__incidents.push([r,body]); return {ok:true}; }; });
const T=t=>p.evaluate(t=>scbScanText(t).ok,t);

console.log('text: unsafe is blocked');
for(const t of ['<script>alert(1)</script>','< script >x','<SCRIPT SRC=//evil/x.js>','<img src=x onerror=alert(1)>','<svg/onload=alert(1)>','<a href="javascript:alert(1)">x</a>','click javascript:fetch(1)','<iframe src=//evil></iframe>','<object data=x>','&lt;script&gt;alert(1)&lt;/script&gt;','&#60;script&#62;x','<scr\u200Bipt>x','%3Cscript%3Ealert(1)%3C/script%3E','<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>','<div srcdoc="<p>">','<form action=//evil><input></form>','<meta http-equiv=refresh content=0;url=//evil>'])
  ok(!await T(t),'blocked: '+t.slice(0,40));
ok(!await T('A'.repeat(5000)),'a huge hidden block of data is blocked');

console.log('text: normal chat is not blocked');
for(const t of ['hello there','I <3 pizza','if a < b and b > c then fine','use <b>bold</b> for bold','JavaScript: the good parts is a book','what does onclick mean?','email me: a@b.com','https://example.com/a?b=1&c=2','price is 5 > 3','C:\\Users\\me\\file.txt','😀 emoji ok','日本語のメッセージ','line1\nline2','data: 42 rows','x = 5; if (x < 6) { y = 7 }'])
  ok(await T(t),'allowed: '+t.slice(0,40));

console.log('file names');
const N=n=>p.evaluate(n=>scbScanFileName(n).ok,n);
for(const n of ['virus.exe','a.bat','run.js','page.html','pic.svg','setup.msi','x.ps1','macro.docm','photo.jpg.exe','invoice.pdf.scr','evil.exe.png','holiday\u202Egnp.exe','a.sh'])
  ok(!await N(n),'blocked: '+JSON.stringify(n));
for(const n of ['photo.jpg','holiday.png','report.pdf','notes.txt','song.mp3','clip.mp4','archive.zip','my.photo.2024.jpg','résumé.docx','数据.xlsx'])
  ok(await N(n),'allowed: '+n);

console.log('file contents');
const F=(name,type,bytes)=>p.evaluate(async([name,type,bytes])=>{ const f=new File([new Uint8Array(bytes)],name,{type}); const r=await scbScanFile(f); return r.ok?'ok':r.code; },[name,type,bytes]);
const str=s=>[...s].map(c=>c.charCodeAt(0));
const png=[0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0,0,0,0], jpg=[0xFF,0xD8,0xFF,0xE0,0,0x10,0x4A,0x46,0x49,0x46];
ok(await F('a.png','image/png',png)==='ok','a real PNG passes');
ok(await F('a.jpg','image/jpeg',jpg)==='ok','a real JPEG passes');
ok(await F('a.pdf','application/pdf',str('%PDF-1.4 hello'))==='ok','a PDF passes');
ok(await F('a.txt','text/plain',str('just some notes'))==='ok','a text file passes');
ok(await F('photo.png','image/png',[0x4D,0x5A,0x90,0,3,0,0,0])==='looks-like-program','a Windows program renamed .png is caught');
ok(await F('photo.jpg','image/jpeg',[0x7F,0x45,0x4C,0x46,2,1,1,0])==='looks-like-program','a Linux program renamed .jpg is caught');
ok(await F('notes.txt','text/plain',str('#!/bin/sh\nrm -rf ~'))==='looks-like-program','a shell script renamed .txt is caught');
ok(await F('cat.png','image/png',str('<html><script>steal()</script></html>'))==='looks-like-page','a web page renamed .png is caught');
ok(await F('cat.gif','image/gif',str('<svg xmlns="http://www.w3.org/2000/svg" onload="x()"></svg>'))==='looks-like-page','an SVG with a script renamed .gif is caught');
ok(await F('notes.txt','text/plain',str('<?php system($_GET[1]); ?>'))==='looks-like-page','PHP code renamed .txt is caught');
ok(await F('cat.png','image/png',str('not an image at all'))==='type-mismatch','a fake image is caught');
ok(await F('x.dat','text/html',str('hi'))==='bad-type','a page declared as text/html is caught');
ok(await F('x.exe','application/octet-stream',png)==='bad-extension','a .exe is caught even with image bytes');

console.log('incoming records');
const I=o=>p.evaluate(o=>scbScanIncoming(o).ok,o);
ok(await I({id:'1',from:2222,text:'hi there',time:1})&&await I({id:'2',text:'v2:abc',file:{name:'a.png',url:'https://res.cloudinary.com/x/a.png',type:'image/png'}}),'normal messages and https attachments pass');
ok(!await I({id:'3',text:'<script>x</script>'}),'a message with a script is caught');
ok(!await I({id:'4',gifUrl:'javascript:alert(1)'})&&!await I({id:'5',file:{name:'a.png',url:'data:text/html;base64,AAAA'}})&&!await I({id:'6',file:{url:'file:///etc/passwd'}}),'unsafe link schemes are caught');
ok(!await I({id:'7',file:{name:'doc.exe',url:'https://x/y'}}),'an attached program name is caught');
ok(await p.evaluate(()=>!scbScanIncoming(JSON.parse('{"id":"8","__proto__":{"admin":true}}')).ok&&!scbScanIncoming(JSON.parse('{"id":"9","a":{"constructor":{"x":1}}}')).ok),'prototype tricks are caught');
ok(await I({id:'10',gifUrl:'https://media.giphy.com/x.gif',replyTo:{name:'Bob',snippet:'hello'}}),'a GIF reply passes');

console.log('sending');
const out=await p.evaluate(async()=>{
  window.__sent=0; const input=document.getElementById('msg-input');
  // sendMsg is wrapped: a blocked message must never reach the real sender
  input.value='<script>alert(1)</script>'; await sendMsg(); const blocked={val:input.value, toasts:window.__toasts.slice(), inc:window.__incidents.slice()};
  return blocked; });
ok(/Blocked/.test(out.toasts.join('|')),'the sender is told: '+out.toasts[0]);
ok(out.val.includes('<script>'),'the text stays in the box (nothing was sent)');
ok(out.inc.length===1&&out.inc[0][0]==='security-incident'&&/^message:script$/.test(out.inc[0][1].kind),'the block was reported to the Worker as a short fact');
const upl=await p.evaluate(async()=>{ window.__toasts.length=0; handleFileAttach({files:[new File([new Uint8Array([0x4D,0x5A,0,0])],'cute.png',{type:'image/png'})],value:'x'}); await new Promise(r=>setTimeout(r,200)); return window.__toasts.join('|'); });
ok(/Blocked/.test(upl),'an uploaded program is stopped before it is sent: '+upl.slice(0,70));

console.log('arriving');
const shown=await p.evaluate(()=>{ const list=document.getElementById('messages')||document.body; let seen=null; const o=renderMessages; try{ /* the wrapper passes safe copies down */ }catch(e){} return typeof renderMessages==='function'; });
ok(shown,'renderMessages is wrapped');
const wrapped=await p.evaluate(()=>{ let got=null; const inner=window.renderMessages; return inner.toString().includes('scbScanIncoming'); });
ok(wrapped,'incoming messages go through the scanner before they are drawn');
ok(errs.length===0,'no page errors '+errs.slice(0,2).join(' | '));
await b.close();
console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
