// A removed ban unblocks the phone; one-off data jobs are commands, not buttons.
// Run: node scripts/local-test/unban-and-tidy.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const run = (answer, unsent) => p.evaluate(async ([answer, unsent]) => {
    localStorage.setItem('cc_age_blocked', '1'); localStorage.setItem('cc_dob_refused', String(Date.now()));
    unsent ? localStorage.setItem('cc_ban_unsent', '1') : localStorage.removeItem('cc_ban_unsent');
    window._blacklistViaWorker = _blacklistViaWorker = async () => answer;
    return { blocked: await _stillAgeBlocked('a@x.com'), flag: localStorage.getItem('cc_age_blocked'), dob: localStorage.getItem('cc_dob_refused') };
  }, [answer, unsent]);
  let r = await run({ blocked: false });
  ok(r.blocked === false && !r.flag && !r.dob, 'ban removed on the server: the phone is unblocked');
  for (const [a, label] of [[{ blocked: true }, 'still banned'], [null, 'no answer'], [{ limited: true }, 'refused for asking too often']]) {
    r = await run(a); ok(r.blocked === true && r.flag === '1', label + ': stays blocked');
  }
  // A ban that never reached the server: it stays, is sent again, and can then be lifted.
  const u = await p.evaluate(async () => {
    localStorage.setItem('cc_age_blocked', '1'); localStorage.setItem('cc_ban_unsent', '1');
    let reach = false, sent = 0;
    window._blacklistViaWorker = _blacklistViaWorker = async url => url === BLACKLIST_ADD_ENDPOINT ? (sent++, reach ? { ok: true } : null) : { blocked: false };
    const realRef = fbdb.ref.bind(fbdb); fbdb.ref = () => { throw new Error('offline'); };
    const out = { offline: await _stillAgeBlocked('a@x.com'), kept: localStorage.getItem('cc_ban_unsent') };
    reach = true; out.online = await _stillAgeBlocked('a@x.com'); out.left = localStorage.getItem('cc_ban_unsent');
    out.lifted = await _stillAgeBlocked('a@x.com'); out.sent = sent;
    fbdb.ref = realRef;
    // The direct database write counts as delivered too.
    window._blacklistViaWorker = _blacklistViaWorker = async () => null; window.getDeviceIP = getDeviceIP = async () => null;
    await blockDeviceForAge('a@x.com'); out.direct = localStorage.getItem('cc_ban_unsent');
    return out;
  });
  ok(u.offline === true && u.kept === '1', 'a ban that cannot be sent stays, and is remembered as unsent');
  ok(u.online === true && !u.left && u.sent === 2, 'it is sent again once the server answers');
  ok(u.lifted === false, 'after the owner removes it, the phone is unblocked');
  ok(!u.direct, 'a ban written straight to the database is not treated as unsent');
  const t = await p.evaluate(async () => {
    const out = document.createElement('pre');
    me.number = 1111; await _runTestCommand('tidy', out); const other = out.textContent;
    me.number = ADMIN_NUMBER; await _runTestCommand('tidy', out); const list = out.textContent;
    let ran = 0; window.confirm = () => false; window.adminBackfillMemberSets = adminBackfillMemberSets = async () => { ran++; };
    await _runTestCommand('tidy member-index', out); const no = [out.textContent, ran];
    window.confirm = () => true; await _runTestCommand('tidy member-index', out);
    return { other, list, no, ran };
  });
  ok(/Owner only/.test(t.other), 'tidy is owner only');
  ok(/parent-emails/.test(t.list) && /report-storage/.test(t.list), 'tidy lists the jobs');
  ok(/Cancelled/.test(t.no[0]) && t.no[1] === 0 && t.ran === 1, 'a job without its own question asks first');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
