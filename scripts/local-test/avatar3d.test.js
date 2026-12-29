// The 3D avatar: saved choices are sanitised, the editor changes the picture,
// saving makes it the profile picture, and others can turn it from the profile.
const { chromium } = require('playwright');
const { openApp } = require('./app-helper');
let failed = 0;
const ok = (name, cond, extra) => { console.log((cond ? '  PASS ' : '  FAIL ') + name + (cond || extra === undefined ? '' : ' -> ' + JSON.stringify(extra))); if (!cond) failed++; };

(async () => {
  const b = await chromium.launch();
  for (const [label, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 780 }]]) {
    console.log(label);
    const { p, errs } = await openApp(b, { viewport, seed: { 'users/2222': { number: 2222, name: 'Bob Builder', avatar3d: { hair: 'curly', hat: '<img src=x>', skin: 99 } } } });
    ok('unknown choices from another account are dropped', await p.evaluate(() => { const c = avatarConfig(lookupUser(2222).avatar3d); return c.hair === 'curly' && c.hat === 'none' && c.skin === 1; }));
    ok('every option in every list draws', await p.evaluate(() => {
      const keys = new Set();
      Object.entries(AV_CHOICES).forEach(([k, set]) => Object.keys(set).forEach(v => { buildAvatarParts({ [k]: v }).forEach(x => keys.add(x.key)); }));
      buildAvatarParts({ wear: Object.keys(AV_WEAR) });
      return keys.size > 5;
    }));
    await p.evaluate(() => { openAvatarEditor(); }); await p.waitForTimeout(200);
    ok('picture dialog offers a 3D avatar', await p.isVisible('#av3d-open-btn'));
    await p.click('#av3d-open-btn'); await p.waitForTimeout(400);
    ok('editor opens with one dialog', await p.evaluate(() => _modalZStack.length === 1 && !!document.getElementById('av3d-canvas')), await p.evaluate(() => _modalZStack.length));
    const shot = () => p.evaluate(() => document.getElementById('av3d-canvas').toDataURL());
    const before = await shot();
    await p.click('.av3d-tab:has-text("Extras")'); await p.click('.av3d-chip[data-value="crown"]'); await p.click('.av3d-chip[data-value="wings"]');
    await p.click('.av3d-tab:has-text("Pose")'); await p.click('.av3d-chip[data-value="wave"]'); await p.waitForTimeout(200);
    const after = await shot();
    ok('choices change the picture', before !== after);
    await p.focus('#av3d-canvas'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(150);
    ok('arrow keys turn it', (await shot()) !== after);
    const fit = await p.evaluate(() => { const m = document.querySelector('#av3d-modal .modal').getBoundingClientRect(); return { left: m.left, right: m.right, w: innerWidth, side: document.querySelector('.av3d-body').scrollWidth - document.querySelector('.av3d-body').clientWidth }; });
    ok('dialog fits the screen', fit.left >= 0 && fit.right <= fit.w && fit.side <= 1, fit);
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/av-' + label + '.png' });
    await p.click('#av3d-save'); await p.waitForTimeout(600);
    const saved = await p.evaluate(() => { const u = __fake.get('users/1111'); return { pic: String(u.avatar).slice(0, 23), size: String(u.avatar).length, hat: u.avatar3d && u.avatar3d.hat, open: document.getElementById('av3d-modal').classList.contains('visible') }; });
    ok('saving stores the picture and the choices', saved.pic === 'data:image/jpeg;base64,' && saved.size < 40000 && saved.hat === 'crown' && !saved.open, saved);
    ok('a later profile save keeps the avatar', await p.evaluate(async () => { await registerOrUpdate(); await new Promise(r => setTimeout(r, 300)); const u = __fake.get('users/1111'); return !!(u.avatar3d && u.avatar3d.hat === 'crown' && u.avatar.startsWith('data:image/jpeg')); }));
    await p.evaluate(() => openUserProfile(2222)); await p.waitForTimeout(200);
    await p.click('#user-profile-3d-btn'); await p.waitForTimeout(300);
    ok('others can turn it, without the editing controls', await p.evaluate(() => document.getElementById('av3d-modal').classList.contains('viewing') && document.getElementById('av3d-save').hidden && !!document.getElementById('av3d-canvas') && _modalZStack.length === 1));
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok('Escape closes it and frees the renderer', await p.evaluate(() => !document.getElementById('av3d-modal').classList.contains('visible') && _av3d === null));
    ok('no script errors', !errs.length, errs);
    await p.context().close();
  }
  await b.close();
  console.log(failed ? failed + ' FAILED' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
