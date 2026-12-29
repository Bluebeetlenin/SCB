// Dev tool: how much of the English text each language covers. Usage: node scripts/i18n/coverage.js
const fs=require('fs'), path=require('path'); const dir=path.join(__dirname,'..','..','i18n');
const src=JSON.parse(fs.readFileSync(path.join(dir,'_source.json'),'utf8'));
const norm=x=>x.replace(/\s+/g,' ').trim();
const langs='zh hi es ar fr bn pt id ur ru de ja pcm arz mr vi te sw ha'.split(' ');
console.log('lang  modals    page      attrs     code      bad-placeholders');
for(const l of langs){
  const f=path.join(dir,l+'.json'); let cat={}; try{ cat=JSON.parse(fs.readFileSync(f,'utf8')); }catch(e){}
  const have=new Set(Object.keys(cat).map(norm));
  const pct=a=>{ const n=a.filter(x=>have.has(x)).length; return (n+'/'+a.length).padEnd(9); };
  let bad=0; for(const k of Object.keys(cat)){ const a=(k.match(/\{\d+\}/g)||[]).sort().join(), b=(String(cat[k]).match(/\{\d+\}/g)||[]).sort().join(); if(a!==b) bad++; }
  console.log(l.padEnd(5),pct(src.modal),pct(src.page),pct(src.attributes),pct(src.code),bad);
}
