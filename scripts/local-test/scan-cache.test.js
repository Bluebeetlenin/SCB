// Saved file scan results expire after 7 days and belong to the exact contents.
// Run: node scripts/local-test/scan-cache.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const r = await p.evaluate(async () => {
    let calls = 0, verdict = 'clean';
    window.scanFileForThreats = scanFileForThreats = async () => { calls++; return { status: verdict }; };
    const head = 'data:text/plain;base64,' + 'A'.repeat(300);
    const out = {};
    await scanFileForThreatsCached(head + 'one'); await scanFileForThreatsCached(head + 'one'); out.same = calls;
    verdict = 'malicious';
    out.other = (await scanFileForThreatsCached(head + 'two')).status;
    out.blobs = [(await scanFileForThreatsCached(new Blob(['x1']))).status, calls];
    await scanFileForThreatsCached(new Blob(['x2'])); out.blobCalls = calls;
    const before = calls, realNow = Date.now;
    Date.now = () => realNow() + 8 * 864e5;
    out.later = (await scanFileForThreatsCached(head + 'one')).status; out.rescanned = calls - before;
    Date.now = realNow;
    return out;
  });
  ok(r.same === 1, 'the same file is scanned once');
  ok(r.other === 'malicious', 'a different file that starts the same way gets its own result');
  ok(r.blobCalls === r.blobs[1] + 1, 'two files of the same size get their own scans');
  ok(r.rescanned === 1 && r.later === 'malicious', 'after 7 days it is scanned again');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
