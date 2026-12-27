// The GIF / emoji panel is a small box in the corner above its button, on desktop, phone and right-to-left.
// Run: node scripts/local-test/gif-picker.test.js
const { chromium } = require('playwright'); const h = require('./app-helper');
let failed = 0; const ok = (c, m, extra) => { console.log((c ? '  PASS ' : '  FAIL ') + m + (c || extra === undefined ? '' : ' ' + JSON.stringify(extra))); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [name, viewport, touch] of [['desktop', { width: 1280, height: 800 }, false], ['phone', { width: 390, height: 844 }, true]]) {
    const { p, errs, ctx } = await h.openApp(b, { viewport, touch });
    await p.evaluate(() => openChat(contacts.find(x => x && x.key === 'dm_1111_2222'))); await p.waitForTimeout(800);
    const measure = dir => p.evaluate(dir => {
      document.documentElement.dir = dir;
      const picker = document.getElementById('gif-picker'); picker.classList.remove('visible'); toggleGif();
      document.getElementById('gif-grid').innerHTML = '<div><div style="height:600px"></div></div>';
      const r = picker.getBoundingClientRect(), f = document.getElementById('chat-footer').getBoundingClientRect();
      return { w: r.width, h: r.height, left: r.left - f.left, right: f.right - r.right, above: r.bottom <= f.top + 1, top: r.top, attr: document.getElementById('gif-attribution').getBoundingClientRect().bottom <= r.bottom + 1 };
    }, dir);
    const a = await measure('ltr');
    ok(a.w <= 340 && a.h <= 321, name + ': no bigger than 340 by 320', a);
    ok(Math.abs(a.left - 8) < 2 && a.above && a.top >= 0 && a.attr, name + ': sits in the corner above the message box, all of it on screen', a);
    // Many GIFs must scroll down, never spill into extra columns off to the side.
    await measure('ltr');
    const g = await p.evaluate(async () => {
      const svg = h => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="' + h + '"><rect width="200" height="' + h + '" fill="red"/></svg>');
      renderGifs(Array.from({ length: 12 }, (_, i) => ({ images: { fixed_height_small: { url: svg(120 + i * 10) } } })));
      await new Promise(r => setTimeout(r, 600));
      const grid = document.getElementById('gif-grid'), box = grid.getBoundingClientRect();
      const inside = [...grid.querySelectorAll('img')].filter(i => i.getBoundingClientRect().right <= box.right + 1).length;
      const down = grid.scrollHeight > grid.clientHeight; grid.style.scrollBehavior = 'auto'; grid.scrollTop = grid.scrollHeight;
      return { inside, sideways: grid.scrollWidth - grid.clientWidth, down, lastSeen: grid.querySelector('img:last-of-type') && grid.scrollTop > 0 };
    });
    ok(g.inside === 12 && g.sideways <= 0 && g.down && g.lastSeen, name + ': all 12 GIFs are in two columns that scroll down', g);
    const r = await measure('rtl');
    ok(Math.abs(r.right - 8) < 2 && r.w <= 340, name + ': right-hand corner in right-to-left', r);
    ok(errs.length === 0, name + ': no errors' + (errs[0] ? ': ' + errs[0] : ''));
    if (name === 'desktop' && process.env.SHOT) { await measure('ltr'); await p.evaluate(() => { document.getElementById('gif-grid').innerHTML = ''; switchGifPickerTab('emoji'); }); await p.waitForTimeout(800); await p.screenshot({ path: process.env.SHOT }); }
    await ctx.close();
  }
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
