// Renders the landing page glass art to small WebP images in images/landing/.
// Needs three.js (not part of the repo): npm install three@0.170.0 --prefix /tmp/scb-three
// Run:  THREE_DIR=/tmp/scb-three/node_modules/three node scripts/render-art/render.js [name ...]
// Output is deterministic enough to re-make; edit configs.js and run again.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), cp = require('child_process');
const THREE_DIR = process.env.THREE_DIR || '/tmp/scb-three/node_modules/three';
const OUT = path.join(__dirname, '..', '..', 'images', 'landing');
const only = process.argv.slice(2); const configs = require('./configs').filter(c => !only.length || only.includes(c.name));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const cfg of configs) {
    const p = await b.newPage({ viewport: { width: cfg.w, height: cfg.h } });
    p.on('pageerror', e => console.log('pageerror', e.message.slice(0, 200)));
    await p.addInitScript(c => { window.__cfg = c; }, cfg);
    await p.route('http://local/**', r => { const u = new URL(r.request().url()); const f = u.pathname === '/scene.html' ? path.join(__dirname, 'scene.html') : path.join(THREE_DIR, u.pathname.replace(/^\/three\//, ''));
      if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript' }); });
    await p.goto('http://local/scene.html'); await p.waitForFunction('window.__done===true', null, { timeout: 300000 });
    const png = path.join(OUT, cfg.name + '.png'); await p.locator('#c').screenshot({ path: png });
    const webp = path.join(OUT, cfg.name + '.webp'); cp.execFileSync('convert', [png, '-quality', '82', webp]); fs.unlinkSync(png);
    console.log(cfg.name, Math.round(fs.statSync(webp).size / 1024) + ' KB'); await p.close();
  }
  await b.close(); process.exit(0);
})();
