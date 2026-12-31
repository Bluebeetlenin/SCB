// Files are encrypted before upload and opened again for the reader, up to the 50 MB limit.
// Run: node scripts/local-test/sealed-files.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const r = await p.evaluate(async () => {
    const store = {}; let n = 0;
    const upload = async blob => { const u = 'https://res.cloudinary.com/x/' + (++n); store[u] = blob; return u; };
    const realFetch = window.fetch; window.fetch = async (u, o) => store[u] ? new Response(store[u]) : realFetch(u, o);
    const text = 'hello <script>x</script>', file = new File([text], 'a.html', { type: 'text/html' });
    const s = await scbSealFile(file, upload);
    const meta = { ...s, type: 'text/html', name: 'a.html', size: file.size };
    const o = await scbOpenFile(meta);
    const bubble = document.createElement('div'); renderFileBubble(bubble, meta); await new Promise(r => setTimeout(r, 200));
    const out = { shape: Object.keys(s).join(), hidden: !(await store[s.url].text()).includes('hello'), back: (await o.blob.text()) === text, type: o.blob.type, link: (bubble.querySelector('a.file-dl') || {}).href || '' };
    // 10 MB exactly in one piece, one byte more in two, and the largest allowed file
    out.sizes = [];
    for (const size of [SEAL_MAX_BYTES, SEAL_MAX_BYTES + 1, MAX_UPLOAD_BYTES]) {
      const bytes = new Uint8Array(size); for (let i = 0; i < size; i += 4099) bytes[i] = i % 251;
      const big = await scbSealFile(new File([bytes], 'big.bin'), upload), pieces = big.parts ? big.parts.map(x => x.url) : [big.url];
      const got = new Uint8Array(await (await scbOpenFile({ ...big, type: '', size })).blob.arrayBuffer());
      let same = got.length === size; for (let i = 0; same && i < size; i += 4099) same = got[i] === bytes[i]; same = same && got[size - 1] === bytes[size - 1];
      out.sizes.push({ size, pieces: pieces.length, same, fits: pieces.every(u => store[u].size <= 10 * 1024 * 1024) }); out.big = big;
      if (size === SEAL_MAX_BYTES + 1) out.two = big;
    }
    const opens = f => scbOpenFile({ type: '', ...f }).then(() => true, () => false), two = out.two, [x, y] = two.parts;
    out.swapped = await opens({ fk: two.fk, url: 's1', parts: [y, x] }); out.missing = await opens({ fk: two.fk, url: 's2', parts: [x] }); out.junk = await opens({ fk: two.fk, url: 's3', parts: 'no' });
    // A big file is not fetched until someone presses Open
    const waiting = document.createElement('div'); _scbOpened.clear(); let fetched = 0; const f2 = window.fetch; window.fetch = (...a) => { fetched++; return f2(...a); };
    renderFileBubble(waiting, { ...two, name: '<b>big</b>.bin', type: '', size: SEAL_MAX_BYTES + 1 }); await new Promise(r => setTimeout(r, 200));
    out.early = fetched; out.name = waiting.querySelector('.file-name').textContent; out.injected = !!waiting.querySelector('b');
    scanFileForThreatsCached = async () => ({ status: 'clean' }); waiting.querySelector('button').click(); await new Promise(r => setTimeout(r, 1500));
    out.opened = (waiting.querySelector('a.file-dl') || {}).href || '';
    delete out.big; delete out.two; return out;
  });
  ok(r.hidden, 'what is uploaded cannot be read'); ok(r.back, 'the reader gets the same file back');
  ok(r.shape === 'url,fk,fiv', 'files up to 10 MB keep the shape older versions can open');
  ok(r.type === 'application/octet-stream', 'a page file is only ever a download');
  ok(r.link.startsWith('blob:'), 'the bubble links to the opened copy');
  for (const s of r.sizes) ok(s.same && s.fits, (s.size / 1048576).toFixed(2) + ' MB: encrypted in ' + s.pieces + ' piece(s) that fit, and comes back whole');
  ok(!r.swapped && !r.missing && !r.junk, 'swapped, missing or strange pieces are refused');
  ok(r.early === 0 && r.name === '<b>big</b>.bin' && !r.injected, 'a big file waits for a press');
  ok(r.opened.startsWith('blob:'), 'and then opens');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit(failed ? 1 : 0);
})();
