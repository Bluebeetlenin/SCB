// Renders the landing page glass art to small WebP images in images/landing/.
// Needs three.js (not part of the repo): npm install three@0.170.0 --prefix /tmp/scb-three
// Run:  THREE_DIR=/tmp/scb-three/node_modules/three node scripts/render-art/render.js [name ...]
// Output is deterministic enough to re-make; edit configs.js and run again.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), cp = require('child_process');
const THREE_DIR = process.env.THREE_DIR || '/tmp/scb-three/node_modules/three';
const OUT = path.join(__dirname, '..', '..', 'images', 'landing'), SPR = path.join(OUT, 's');
const only = process.argv.slice(2); const configs = require('./configs').filter(c => !only.length || only.includes(c.name));
(async () => {
  fs.mkdirSync(SPR, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const cfg of configs) {
    const p = await b.newPage({ viewport: { width: cfg.w, height: cfg.h } });
    p.on('pageerror', e => console.log('pageerror', e.message.slice(0, 200)));
    await p.addInitScript(c => { window.__cfg = c; }, Object.assign({}, cfg, { sprites: true }));
    await p.route('http://local/**', r => { const u = new URL(r.request().url()); const f = u.pathname === '/scene.html' ? path.join(__dirname, 'scene.html') : path.join(THREE_DIR, u.pathname.replace(/^\/three\//, ''));
      if (!fs.existsSync(f)) return r.fulfill({ status: 404 }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript' }); });
    await p.goto('http://local/scene.html'); await p.waitForFunction('window.__done===true', null, { timeout: 300000 });
    const png = path.join(OUT, cfg.name + '.png'); await p.locator('#c').screenshot({ path: png });
    const webp = path.join(OUT, cfg.name + '.webp'); cp.execFileSync('convert', [png, '-quality', '82', webp]); fs.unlinkSync(png);
    console.log(cfg.name, 'backdrop', Math.round(fs.statSync(webp).size / 1024) + ' KB');
    // One transparent image per shape, so the page can drift and tilt each one on its own.
    let total = 0;
    for (let i = 0; i < cfg.shapes.length; i++) {
      const o = await p.evaluate(k => window.__sprite(k), i), base = path.join(SPR, cfg.name + '-' + i), dec = d => Buffer.from(d.split(',')[1], 'base64');
      fs.writeFileSync(base + '.c.png', dec(o.color)); fs.writeFileSync(base + '.m.png', dec(o.mask));
      cp.execFileSync('convert', [base + '.c.png', base + '.m.png', '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', '-quality', '86', '-define', 'webp:alpha-quality=92', base + '.webp']);
      fs.unlinkSync(base + '.c.png'); fs.unlinkSync(base + '.m.png'); total += fs.statSync(base + '.webp').size;
    }
    console.log(cfg.name, cfg.shapes.length, 'shapes', Math.round(total / 1024) + ' KB'); await p.close();
  }
  require('./make-css').write(); await b.close(); process.exit(0);
})();
