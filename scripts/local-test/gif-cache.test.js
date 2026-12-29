// A repeated GIF search is answered from memory. Run: node scripts/local-test/gif-cache.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const r = await p.evaluate(async () => {
    let calls = 0, bad = false;
    window.fetch = async () => { calls++; return new Response(JSON.stringify(bad ? { meta: { status: 429, msg: 'slow down' } } : { data: [] })); };
    const out = {};
    await _fetchGifs('endpoint=search&q=cat'); await _fetchGifs('endpoint=search&q=cat'); out.same = calls;
    await _fetchGifs('endpoint=search&q=dog'); out.other = calls;
    bad = true; const f = await _fetchGifs('endpoint=search&q=owl'); bad = false; await _fetchGifs('endpoint=search&q=owl'); out.failed = [f.failed, calls];
    const now = Date.now; Date.now = () => now() + 11 * 60000; await _fetchGifs('endpoint=search&q=cat'); Date.now = now; out.old = calls;
    for (let i = 0; i < 30; i++) await _fetchGifs('q=' + i); out.size = _gifCache.size;
    return out;
  });
  ok(r.same === 1 && r.other === 2, 'the same search asks once, a different one asks again');
  ok(r.failed[0] === 'slow down' && r.failed[1] === 4, 'a failed answer is not kept');
  ok(r.old === 5, 'after 10 minutes it asks again');
  ok(r.size === 20, 'at most 20 searches are kept');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
