// The quiet, high-risk helpers: passwords, the lockout, reminder times, message scrambling and escaping.
// Run: node scripts/local-test/core-safety.test.js
const { chromium } = require('playwright'); const h = require('./app-helper');
let failed = 0; const ok = (c, m, extra) => { console.log((c ? '  PASS ' : '  FAIL ') + m + (c || extra === undefined ? '' : ' ' + JSON.stringify(extra))); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await h.openApp(b);
  const pw = await p.evaluate(async () => {
    const one = await hashPasswordV3('correct horse'), two = await hashPasswordV3('correct horse');
    return { form: one.startsWith('v3$'), salted: one !== two, right: await verifyPassword('correct horse', one), wrong: await verifyPassword('Correct horse', one), empty: await verifyPassword('', one) };
  });
  ok(pw.form && pw.salted, 'password hashes are salted and in the current format', pw);
  ok(pw.right === true && pw.wrong === false && pw.empty === false, 'only the exact password is accepted', pw);
  const lock = await p.evaluate(() => {
    const id = '7777'; _clearLoginRateLimit(id); const seen = [];
    for (let i = 0; i < 5; i++) seen.push(_recordLoginFailure(id).until > Date.now());
    const locked = !!_checkLoginRateLimit(id); const other = _checkLoginRateLimit('8888');
    const real = Date.now; Date.now = () => real() + 6 * 60000; const later = _checkLoginRateLimit(id); const fresh = _recordLoginFailure(id).count; Date.now = real;
    _clearLoginRateLimit(id); return { seen, locked, other, later, fresh, cleared: _checkLoginRateLimit(id) };
  });
  ok(JSON.stringify(lock.seen) === '[false,false,false,false,true]' && lock.locked && !lock.other, 'the fifth wrong password locks that account only', lock);
  ok(!lock.later && lock.fresh === 1 && !lock.cleared, 'the lock ends after five minutes and counting starts again', lock);
  const when = await p.evaluate(() => {
    const now = Date.now(), r = s => parseReminderTime(s);
    const mins = r('in 10 minutes'), hrs = r('in 2 hours'), tom = r('tomorrow at 3pm'), noon = r('at 12pm'), week = r('every friday at 8pm');
    return { mins: Math.round((mins.next - now) / 60000), hrs: Math.round((hrs.next - now) / 3600000), tom: [new Date(tom.next).getHours(), tom.next > now], noon: [new Date(noon.next).getHours(), noon.next > now], week: [new Date(week.next).getDay(), week.recurHour], bad: [r('at 25:00'), r('at 13pm'), r('tomorrow at 9:75'), r('soon'), r('')] };
  });
  ok(when.mins === 10 && when.hrs === 2, '"in 10 minutes" and "in 2 hours" land on time', when);
  ok(when.tom[0] === 15 && when.tom[1] && when.noon[0] === 12 && when.noon[1] && when.week[0] === 5 && when.week[1] === 20, 'clock times land on the right hour and day, never in the past', when);
  ok(when.bad.every(x => x === null), 'impossible times are refused', when.bad);
  const text = await p.evaluate(() => {
    // The cipher library comes from a CDN, which tests block: a reversible stand-in checks our own wrapping.
    if (!window.CryptoJS) window.CryptoJS = { enc: { Utf8: 'u' }, AES: { encrypt: s => btoa(unescape(encodeURIComponent(s))), decrypt: s => ({ toString: () => decodeURIComponent(escape(atob(s))) }) } };
    const said = 'héllo 👋 <img src=x onerror=1> "quoted" \'single\' & more';
    const d = document.createElement('div'); d.innerHTML = esc(said); const q = document.createElement('div'); q.innerHTML = '<i title="' + esc('" onmouseover="x') + '"></i>';
    return { round: dec(enc(said)) === said, hidden: enc(said) !== said && enc(said).startsWith('v2:'), once: enc(enc(said)) === enc(said) || dec(enc(enc(said))) === said, safe: d.children.length === 0 || !d.querySelector('img'), same: d.textContent === said, attr: q.firstChild.attributes.length, none: esc(null) === '' && esc(undefined) === '' };
  });
  ok(text.round && text.hidden && text.once, 'scrambled text comes back exactly and is never wrapped twice', text);
  ok(text.safe && text.same && text.attr === 1 && text.none, 'typed markup stays text, in bodies and in attributes', text);
  ok(errs.length === 0, 'no errors' + (errs[0] ? ': ' + errs[0] : ''));
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
