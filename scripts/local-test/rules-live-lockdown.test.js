// Proves the publish candidate changes NOTHING about today's live rules except the lockdown switch:
// remove the lockdown wrapper from every rule and the result must equal the live rules exactly.
// Run: node scripts/local-test/rules-live-lockdown.test.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'../..');
const live=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_LIVE_2026-12-18.json'),'utf8')).rules;
const cand=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json'),'utf8')).rules;
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const LOCK="(root.child('lockdown').child('active').val() != true || (auth != null && auth.token.number == '2015')) && (";
const added=['lockdown','lockdown_private','security_alert','security_incidents'];
const strip=(n)=>{ const o={}; for(const k of Object.keys(n)){ const v=n[k];
  if((k==='.read'||k==='.write')&&typeof v==='string'&&v.startsWith(LOCK)&&v.endsWith(')')) o[k]=v.slice(LOCK.length,-1);
  else if(v&&typeof v==='object'&&!Array.isArray(v)) o[k]=strip(v); else o[k]=v; } return o; };
const c2=strip(cand); for(const k of added) delete c2[k];
ok(JSON.stringify(c2)===JSON.stringify(live),'without the lockdown wrapper and the four new nodes, the candidate equals the live rules exactly');
ok(added.every(k=>cand[k]),'the four lockdown nodes are added');
const count=(n)=>{let c=0;for(const k of Object.keys(n)){const v=n[k]; if((k==='.read'||k==='.write')&&v!==false) c++; else if(v&&typeof v==='object'&&!Array.isArray(v)&&k[0]!=='.') c+=count(v);} return c;};
const liveCount=count(live), wrapped=(function w(n){let c=0;for(const k of Object.keys(n)){const v=n[k]; if((k==='.read'||k==='.write')&&typeof v==='string'&&v.startsWith(LOCK)) c++; else if(v&&typeof v==='object'&&!Array.isArray(v)&&k[0]!=='.') c+=w(v);} return c;})(Object.fromEntries(Object.entries(cand).filter(([k])=>!added.includes(k))));
ok(wrapped===liveCount,'every live read and write rule ('+liveCount+') carries the lockdown check');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
