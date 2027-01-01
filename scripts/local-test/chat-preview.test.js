// The last message in the chat list uses the room there is: it is cut by the edge of the row, not after a few letters.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper'); const s = require('./serve');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const LONG = 'thankyou for being such a good friend to me this year, see you all at the party on saturday evening when the band has finished playing';
(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [['desktop', {}], ['phone', { viewport: { width: 390, height: 844 }, touch: true }]]) {
    const { p, errs } = await openApp(b, opts);
    if (name === 'phone') await p.click('#home-back-btn'); // the home screen covers the list
    const rows = await p.evaluate(text => {
      const c = convosCache.find(x => x.key === 'dm_1111_2222');
      c.messages = [{ id: 'z1', from: 2222, sender: 2222, text, time: Date.now() }];
      renderSidebar();
      const all = [...document.querySelectorAll('#sb-list .sb-item, .sb-item')].filter(r => /thankyou/.test(r.textContent));
      return all.map(r => { const e = r.querySelector('.sb-item-preview'), i = r.querySelector('.sb-item-info'), cs = getComputedStyle(e);
        return { text: e.textContent, width: e.clientWidth, clipped: e.scrollWidth > e.clientWidth, lines: Math.round(e.getBoundingClientRect().height / parseFloat(cs.lineHeight || 16)) || 1, fills: e.clientWidth >= i.clientWidth - 2, dots: cs.textOverflow, over: r.scrollWidth > r.clientWidth + 1 }; });
    }, LONG);
    console.log(name, JSON.stringify(rows[0]));
    ok(rows.length > 0 && rows.every(r => r.text === LONG && r.width > 100), name + ': the whole message is in the row');
    ok(rows.every(r => r.clipped && r.dots === 'ellipsis' && r.fills), name + ': it runs to the edge and ends in dots');
    ok(rows.every(r => !r.over && r.lines <= 1), name + ': still one line, nothing sticks out');
    ok(errs.length === 0, name + ': no page errors ' + errs.slice(0, 2).join(' | '));
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-' + name + '.png' });
    await p.context().close();
  }
  await b.close(); if (s.close) s.close();
  console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
