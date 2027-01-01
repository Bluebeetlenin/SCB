// Step 2 of EMAIL_DOB_PLAN.md: my email and birth date have a private copy, I can read them back from it,
// friends' birthday notices use a month-and-day field instead of the full date, and the family checks do not
// need another account's birth date.
// Run: node scripts/local-test/private-profile.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={};
  out.md=[scbBirthMonthDay('1990-03-07'),scbBirthMonthDay('2012-12-31'),scbBirthMonthDay(''),scbBirthMonthDay('nonsense'),scbBirthMonthDay('2012-13-40')];
  // 1. save writes the private copy
  me.email='alice@example.com'; me.birthdate='1990-03-07';
  await fbdb.ref('users/1111').remove(); await fbdb.ref('users_private/1111/email').set('alice@example.com'); usersCache=[]; // the server saves the email
  await registerOrUpdate(); await new Promise(r=>setTimeout(r,300));
  const priv=(await fbdb.ref('users_private/1111').get()).val()||{};
  out.privEmail=priv.email; out.privBirth=priv.birthdate;
  const pub=(await fbdb.ref('users/1111').get()).val()||{};
  out.pubBday=pub.bday; out.pubEmail=pub.email; out.pubBirth=pub.birthdate;
  // 2. loading back fills a wiped session from the private copy
  me.email=''; me.birthdate=''; me.accountTier='';
  await scbLoadPrivateProfile();
  out.backEmail=me.email; out.backBirth=me.birthdate; out.backTier=me.accountTier;
  // 3. friends' birthday notice from the month-day field alone
  const t=new Date(); const mmdd=String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
  localStorage.removeItem('cc_birthday_seen');
  let shown=0; const realBanner=window.showBirthdayBanner; window.showBirthdayBanner=()=>{ shown++; };
  window.sendNotif=()=>{};
  _friends={2222:1};   // birthday notices are for friends
  usersCache=[{number:2222,name:'Bob',bday:mmdd}]; contacts=[{number:2222}];
  checkBirthdaysToday(); out.shownBday=shown;
  localStorage.removeItem('cc_birthday_seen'); usersCache=[{number:2222,name:'Bob',bday:'01-01'}]; if(mmdd==='01-01') usersCache[0].bday='02-02';
  checkBirthdaysToday(); out.shownOther=shown;
  localStorage.removeItem('cc_birthday_seen'); usersCache=[{number:2222,name:'Bob',birthdate:'2001-'+mmdd}];
  checkBirthdaysToday(); out.shownLegacy=shown;
  window.showBirthdayBanner=realBanner;
  return out;
});
ok(r.md[0]==='03-07'&&r.md[1]==='12-31','month and day are taken from a birth date');
ok(r.md[2]===''&&r.md[3]===''&&r.md[4]==='','empty and invalid dates give no month-day');
ok(r.privEmail==='alice@example.com'&&r.privBirth==='1990-03-07','saving keeps the private email and writes the birth date to the private record');
ok(r.pubBday==='03-07','the public record gets a month-and-day field');
ok(r.pubEmail===undefined&&r.pubBirth===undefined,'a new public record carries no email and no full birth date');
ok(r.backEmail==='alice@example.com'&&r.backBirth==='1990-03-07','a session that lost them reads them back from the private record');
ok(r.backTier==='elderly'||r.backTier==='adult','the age group is rebuilt from the private birth date ('+r.backTier+')');
ok(r.shownBday===1,'a friend with only a month-day field gets a birthday notice today');
ok(r.shownOther===1,'a different day gives no notice');
ok(r.shownLegacy===2,'an old record with a full birth date still works');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
