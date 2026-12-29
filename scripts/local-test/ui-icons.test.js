// Buttons, menu rows and headings use the line icons in css/icons.css, not emoji.
const fs=require('fs'), path=require('path');
const root=path.join(__dirname,'..','..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
let fail=0; const ok=(n,c)=>{ console.log((c?'PASS ':'FAIL ')+n); if(!c) fail++; };
const html=read('SoCloudyBro.html'), css=read('css/icons.css');
const have=new Set([...css.matchAll(/\[data-ico='([a-z-]+)'\]/g)].map(m=>m[1]));
const js=fs.readdirSync(path.join(root,'js'),{recursive:true}).filter(f=>f.endsWith('.js')).map(f=>read('js/'+f)).join('\n');
const used=new Set([...html.matchAll(/data-ico="([a-z-]+)"/g)].map(m=>m[1]));
for(const m of js.matchAll(/dataset\.ico\s*=\s*([^;]+);/g)) for(const s of m[1].matchAll(/'([a-z-]+)'/g)) used.add(s[1]);
ok('every icon asked for exists', [...used].every(k=>have.has(k)));
ok('the stylesheet is loaded', /href="\/css\/icons\.css\?v=/.test(html));
const lead=html.slice(html.indexOf('<body')).match(/<(?:button|h2)\b[^<>]*>\s*(?![✕✓▶])[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu)||[];
ok('no button or dialog title starts with an emoji'+(lead.length?': '+lead.join(' | '):''), !lead.length);
const menus=(html.match(/<div class="ctx-item[^<>]*>[^<]*/g)||[]).filter(s=>/>\s*[\u{1F300}-\u{1FAFF}\u{2100}-\u{27BF}]/u.test(s));
ok('no menu row starts with an emoji'+(menus.length?': '+menus.join(' | '):''), !menus.length);
process.exit(fail?1:0);
