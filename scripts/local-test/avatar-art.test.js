// Drawn profile pictures: every one is safe, loads, and becomes a PNG.
const fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'../../js/auth/avatar-art.js'),'utf8');
let failed=0;const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m);if(!c)failed++;};
const art=new Function(src+';return SCB_AVATAR_ART;')(),names=Object.keys(art);
const bad=/<(script|foreignObject|image|iframe|a|style|animate|set)\b|\son[a-z]+\s*=|(href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!#)|<!ENTITY|javascript:/i;
ok(names.length>=30,'there are '+names.length+' pictures');
ok(names.every(n=>art[n].startsWith('<svg xmlns=')&&!bad.test(art[n])),'none can run code or load anything');
(async()=>{
  const {chromium}=require('playwright');const b=await chromium.launch(),p=await b.newPage();
  const broken=await p.evaluate(async art=>{const out=[];for(const [n,s] of Object.entries(art)){const i=new Image();i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s);try{await i.decode();}catch(e){out.push(n);continue;}const c=document.createElement('canvas');c.width=c.height=160;c.getContext('2d').drawImage(i,0,0,160,160);if(!c.toDataURL().startsWith('data:image/png'))out.push(n);}return out;},art);
  ok(!broken.length,'every picture turns into a PNG '+broken.join(' '));
  await b.close();console.log(failed?failed+' FAILED':'all passed');process.exit(failed?1:0);
})();
