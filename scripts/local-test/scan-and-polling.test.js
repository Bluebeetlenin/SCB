// A scan result belongs to the exact file, and Spotify is asked less with the tab hidden.
// Run: node scripts/local-test/scan-and-polling.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const r = await p.evaluate(async () => {
    let calls = 0, verdict = 'clean';
    window.scanFileForThreats = scanFileForThreats = async () => { calls++; return { status: verdict }; };
    const head = 'data:text/plain;base64,' + 'A'.repeat(300), out = {};
    await scanFileForThreatsCached(head + 'one'); await scanFileForThreatsCached(head + 'one'); out.same = calls;
    verdict = 'malicious';
    out.other = (await scanFileForThreatsCached(head + 'two')).status;
    await scanFileForThreatsCached(new Blob(['x1'])); await scanFileForThreatsCached(new Blob(['x2'])); out.blobs = calls;
    let tick = null, polls = 0; const real = window.setInterval;
    window.setInterval = f => { tick = f; return 1; };
    window.pollAndUpdateMusicNP = pollAndUpdateMusicNP = async () => { polls++; };
    startMusicPolling(); window.setInterval = real;
    let hidden = false; Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    polls = 0; for (let i = 0; i < 8; i++) tick(); out.visible = polls;
    hidden = true; polls = 0; for (let i = 0; i < 8; i++) tick(); out.hidden = polls;
    return out;
  });
  ok(r.same === 1, 'the same file is scanned once');
  ok(r.other === 'malicious', 'a different file that starts the same way gets its own result');
  ok(r.blobs === 4, 'two files of the same size get their own scans');
  ok(r.visible === 8 && r.hidden === 2, 'Spotify: every 30 s when visible, every 2 min when hidden (' + r.visible + '/' + r.hidden + ')');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
