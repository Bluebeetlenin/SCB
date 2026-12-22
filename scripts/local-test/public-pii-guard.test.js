// Signing in copies the private email and birth date onto the in-memory account. A later save
// must not write them to the shared record.
// Run: node scripts/local-test/public-pii-guard.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b,{});
const r=await p.evaluate(async()=>{
  const users=await getUsers();
  const mine=users.find(u=>Number(u.number)===Number(me.number));
  delete mine.email; _usersCacheSnapshot.forEach(x=>{ if(Number(x.number)===Number(me.number)){ delete x.email; delete x.birthdate; } });
  mine.email='a@example.invalid'; mine.birthdate='2000-01-01'; mine.bio='changed';
  await saveUsers(users);
  const a=(await fbdb.ref('users/'+me.number).get()).val();
  await _persistOwnRecord(mine);
  const c=(await fbdb.ref('users/'+me.number).get()).val();
  return {save:{bio:a.bio,email:a.email,birthdate:a.birthdate},own:{email:c.email,birthdate:c.birthdate},kept:mine.email};
});
ok(r.save.bio==='changed','the change itself is saved');
ok(!r.save.email&&!r.save.birthdate,'saveUsers() writes no email or birth date to the shared record');
ok(!r.own.email&&!r.own.birthdate,'saving the own record writes none either');
ok(r.kept==='a@example.invalid','the in-memory account still has the email');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
