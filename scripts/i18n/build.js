// Dev tool: builds i18n/<code>.json from scripts/i18n/src/<code>.txt.
// core.txt = the English strings, one per line (line number = index).
// src/<code>.txt = "index|translation", one per line, in the same order.
// Usage: node scripts/i18n/build.js [code ...]   (no codes = every file in src/)
const fs=require('fs'), path=require('path'); const D=__dirname, OUT=path.join(D,'..','..','i18n');
const en=fs.readFileSync(path.join(D,'core.txt'),'utf8').split('\n');
const codes=process.argv.length>2?process.argv.slice(2):fs.readdirSync(path.join(D,'src')).filter(f=>f.endsWith('.txt')).map(f=>f.slice(0,-4));
let fail=0;
for(const c of codes){
  const lines=fs.readFileSync(path.join(D,'src',c+'.txt'),'utf8').split('\n').filter(l=>l.trim());
  const out={}; const probs=[]; let expect=0;
  for(const l of lines){
    const i=l.indexOf('|'); const n=+l.slice(0,i); const t=l.slice(i+1).trim();
    if(n!==expect){ probs.push('index '+expect+' expected, got '+l.slice(0,i)); expect=n; }
    expect++;
    if(!(n>=0&&n<en.length)){ probs.push('index out of range: '+n); continue; }
    if(!t){ probs.push('empty '+n); continue; }
    const a=(en[n].match(/\{\d+\}/g)||[]).sort().join(), b=(t.match(/\{\d+\}/g)||[]).sort().join();
    if(a!==b) probs.push('placeholders differ at '+n);
    out[en[n]]=t;
  }
  const missing=en.length-Object.keys(out).length;
  if(missing) probs.push(missing+' strings missing');
  if(probs.length){ fail++; console.log(c,'PROBLEMS:\n  '+probs.slice(0,12).join('\n  ')); }
  fs.writeFileSync(path.join(OUT,c+'.json'),JSON.stringify(out,null,1)+'\n');
  console.log(c,Object.keys(out).length+'/'+en.length);
}
process.exit(fail?1:0);
