// Speed budget: page weight (fails when it grows by a tenth) and load time on a slowed processor (reported).
//   node scripts/gauntlet-layers/speed.js [--update]
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const s = require('../local-test/serve'); const L = require('./lib');
const root = path.join(__dirname, '../..'), base = path.join(__dirname, 'speed-baseline.json');
const size = d => fs.readdirSync(path.join(root, d), { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(d + '/' + e.name) : /\.(js|css)$/.test(e.name) ? fs.statSync(path.join(root, d, e.name)).size : 0), 0);
(async () => {
  const now = { html: fs.statSync(path.join(root, 'SoCloudyBro.html')).size, js: size('js'), css: size('css') };
  if (process.argv.includes('--update') || !fs.existsSync(base)) { fs.writeFileSync(base, JSON.stringify(now) + '\n'); console.log('WARN baseline written, nothing to compare yet'); }
  const was = JSON.parse(fs.readFileSync(base, 'utf8'));
  for (const k in now) L.ok(now[k] <= was[k] * 1.1, k + ' weight ' + Math.round(now[k] / 1024) + ' KB (was ' + Math.round(was[k] / 1024) + ')');
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await s.install(p, { 'firebase-app-compat': fs.readFileSync(path.join(__dirname, '../local-test/fake-firebase.js'), 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
  await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' });
  const t = await p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return Math.round(n.loadEventEnd); });
  if (t > 6000) L.warn('slow load on a slowed processor', t + ' ms'); else console.log('PASS load on a processor slowed 4x: ' + t + ' ms (files served from disk)');
  await b.close(); L.done();
})().catch(L.crash);
