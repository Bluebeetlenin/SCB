// The word filter catches disguised swearing and leaves ordinary words alone.
// Run: node scripts/local-test/word-filter.test.js
const { chromium } = require('playwright'); const h = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const { p, errs } = await h.openApp(b, { viewport: { width: 1280, height: 800 } });
  const bad = ['fuck', 'FUCKING', 'fuuuck', 'f*ck', 'f.u.c.k', 'f u c k', 'sh1t', 'shitty', 'bitch', 'bitches', 'b!tch', 'a$$', 'asshole', 'motherfucker', 'bullshit', 'pissed', 'dickhead', 'crappy', 'shit!'];
  const good = ['class', 'assess', 'assets', 'pass the salt', 'cockpit', 'cocktail', 'peacock', 'Dickens', 'Scunthorpe', 'shiitake', 'hello', 'grass', 'as soon as', 'a sample', 'scrape'];
  const r = await p.evaluate(([bad, good]) => ({ missed: bad.filter(w => !filterBadWords(w).includes('#')), wrong: good.filter(w => filterBadWords(w) !== w) }), [bad, good]);
  ok(r.missed.length === 0, 'disguised swearing is blocked' + (r.missed.length ? ': missed ' + r.missed.join(', ') : ''));
  ok(r.wrong.length === 0, 'ordinary words are left alone' + (r.wrong.length ? ': changed ' + r.wrong.join(', ') : ''));
  ok(errs.length === 0, 'no page errors' + (errs[0] ? ': ' + errs[0] : ''));
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
