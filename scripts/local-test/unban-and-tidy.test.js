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
  r = await run({ blocked: false }, true);
  ok(r.blocked === true, 'a ban that never reached the server stays');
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
