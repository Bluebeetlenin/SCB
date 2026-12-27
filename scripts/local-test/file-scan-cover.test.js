// A received file is blurred with a spinner while it is scanned, with no progress text.
// Run: node scripts/local-test/file-scan-cover.test.js
const { chromium } = require('playwright'); const h = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const { p, errs } = await h.openApp(b, { viewport: { width: 1280, height: 800 } });
  await p.evaluate(() => openChat(contacts.find(x => x && x.key === 'dm_1111_2222'))); await p.waitForTimeout(800);
  for (const [status, covered] of [['clean', false], ['malicious', true], ['error', false]]) {
    const r = await p.evaluate(async status => {
      let finish; window.scanFileForThreats = () => new Promise(res => { finish = res; });
      const row = document.createElement('div'); row.className = 'msg-row them';
      const bubble = document.createElement('div'); row.appendChild(bubble); document.getElementById('messages-wrap').appendChild(row);
      renderFileBubble(bubble, { name: 'a.txt', type: 'text/plain', size: 5, url: 'data:text/plain,' + status });
      const look = () => ({ blurred: [...bubble.children].some(c => getComputedStyle(c).filter.includes('blur')), spinner: getComputedStyle(bubble, '::after').animationName, text: (bubble.querySelector('.scb-file-scan-note') || {}).textContent || '' });
      for (let i = 0; i < 50 && !finish; i++) await new Promise(r => setTimeout(r, 20));
      const during = look(); finish({ status }); await new Promise(r => setTimeout(r, 100));
      const after = look(); row.remove(); return { during, after };
    }, status);
    ok(r.during.blurred && r.during.spinner === 'spin' && !r.during.text, status + ': blurred with a spinner and no text while scanning');
    ok(r.after.blurred === covered && r.after.spinner === 'none' && (status === 'clean') === !r.after.text, status + ': ' + (covered ? 'stays covered' : 'uncovered') + (status === 'clean' ? ', no note' : ', with a warning'));
  }
  const warn = await p.evaluate(() => {
    const row = document.createElement('div'); row.className = 'msg-row them';
    const bubble = document.createElement('div'); bubble.className = 'bubble'; row.appendChild(bubble); document.getElementById('messages-wrap').appendChild(row);
    const own = 'https://res.cloudinary.com/' + CLOUDINARY_CLOUD + '/raw/upload/v1/scb/x/a.txt';
    const click = (cls, href, state) => {
      bubble.className = 'bubble ' + (state || ''); bubble.innerHTML = '<a class="' + cls + '" href="' + href + '" target="_blank">x</a>';
      const before = document.body.children.length; let stopped;
      const see = e => { stopped = e.defaultPrevented; e.preventDefault(); };
      document.addEventListener('click', see); bubble.firstChild.click(); document.removeEventListener('click', see);
      const asked = !!document.getElementById('_extlnk_open'); if (asked) document.getElementById('_extlnk_cancel').click();
      return { asked, stopped };
    };
    const r = { own: click('file-dl', own), typed: click('', own), other: click('file-dl', 'https://example.com/a.txt'), flagged: click('file-dl', own, 'scb-flagged') };
    row.remove(); return r;
  });
  ok(!warn.own.asked && !warn.own.stopped, 'a shared file opens without the outside-link question');
  ok(warn.typed.asked && warn.other.asked, 'typed links and files kept elsewhere still ask');
  ok(!warn.flagged.asked && warn.flagged.stopped, 'a flagged file cannot be opened');
  ok(errs.length === 0, 'no page errors' + (errs[0] ? ': ' + errs[0] : ''));
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
