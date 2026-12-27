// Random clicking and typing. The same seed repeats the same run: node scripts/gauntlet-layers/monkey.js [seed] [steps]
const { chromium } = require('playwright'); const L = require('./lib');
let seed = Number(process.argv[2]) || 7; const steps = Number(process.argv[3]) || 250;
const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
const words = ['hi', '<img src=x onerror=1>', '😀'.repeat(30), 'a'.repeat(600), '‮abc', '@Bob', '/shrug', '   ', "'\"`${}"];
(async () => {
  const b = await chromium.launch(); console.log('seed ' + seed);
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { p, ctx, errs } = await L.openApp(b, { viewport }); const trail = []; let seen = 0;
    p.on('popup', x => x.close().catch(() => {}));
    await L.openChat(p, 'dm_1111_2222');
    for (let i = 0; i < steps && seen < 3; i++) {
      const what = rnd(10);
      try {
        if (what === 0) { await p.keyboard.press(['Escape', 'Enter', 'Tab'][rnd(3)]); trail.push('key'); }
        else if (what === 1) { await p.keyboard.type(words[rnd(words.length)]); trail.push('type'); }
        else {
          const found = await p.$$('button:visible, [data-act]:visible, [role=button]:visible, .sb-item:visible, input:visible, textarea:visible');
          if (!found.length) { await p.keyboard.press('Escape'); continue; }
          const el = found[rnd(found.length)];
          const label = await el.evaluate(e => (e.id || e.getAttribute('data-act') || e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40));
          if (/log ?out|sign ?out|delete|remove|reset|wipe|clear|leave|block|ban|reload|file/i.test(label)) continue;
          trail.push(label); await el.click({ timeout: 400 });
        }
      } catch (e) {}
      if (errs.length > seen) { L.ok(false, 'script error on ' + viewport.width + 'px after: ' + trail.slice(-5).join(' > '), errs[seen]); seen = errs.length; }
      if (!(await p.evaluate(() => typeof renderSidebar === 'function').catch(() => false))) break;
    }
    L.ok(!seen, steps + ' random actions at ' + viewport.width + 'px, no script errors'); await ctx.close();
  }
  await b.close(); L.done();
})().catch(L.crash);
