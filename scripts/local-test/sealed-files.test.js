// Files are encrypted before upload and opened again for the reader.
// Run: node scripts/local-test/sealed-files.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  window.getConvos=async()=>[]; convosCache=[{key:'dm_1_2',participants:[1,2]}]; activeConvo={key:'dm_1_2',number:2};
  const real=getConvoAesKey; window.getConvoAesKey=async()=>({});
  const text='hello <script>x</script>', file=new File([text],'a.html',{type:'text/html'});
  const s=await scbSealFile(file);
  const sealed=new Uint8Array(await s.blob.arrayBuffer());
  window.fetch=async()=>new Response(sealed);
  const meta={url:'https://res.cloudinary.com/x/f.bin',fk:s.fk,fiv:s.fiv,type:'text/html',name:'a.html',size:file.size};
  const o=await scbOpenFile(meta);
  const bubble=document.createElement('div'); renderFileBubble(bubble,meta);
  await new Promise(r=>setTimeout(r,200));
  const big=await scbSealFile({size:11*1024*1024});
  window.getConvoAesKey=real;
  return {hidden:!new TextDecoder().decode(sealed).includes('hello'), back:(await o.blob.text())===text, type:o.blob.type,
    link:(bubble.querySelector('a.file-dl')||{}).href||'', big};
});
ok(r.hidden,'what is uploaded cannot be read'); ok(r.back,'the reader gets the same file back');
ok(r.type==='application/octet-stream','a page file is only ever a download');
ok(r.link.startsWith('blob:'),'the bubble links to the opened copy'); ok(r.big===null,'over 10 MB goes up as before');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
