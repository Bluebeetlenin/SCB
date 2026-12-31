// Shared by feature tests: opens the real app on the fake backend, already signed in as Alice (#1111)
// with a 1:1 chat (Bob #2222), a group (Carol #3333) and a stranger's message request (#4444).
const fs = require('fs'); const s = require('./serve');
exports.openApp = async function (browser, { viewport = { width: 1280, height: 800 }, seed: extra = {}, media = false, touch = false, who = 1111, context = {}, init } = {}) {
  const ctx = await browser.newContext({ viewport, permissions: media ? ['camera', 'microphone'] : [], hasTouch: touch, isMobile: touch, ...context });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { const t = m.text(); if (/unhandled rejection|violates/i.test(t)) errs.push(t.slice(0, 200)); });
  p.on('dialog', d => d.dismiss().catch(() => {}));
  await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); localStorage.setItem('cc_tutorial_done', '1'); localStorage.setItem('cc_secq_prompted_1111', '1'); } catch (e) {} });
  if (init) await init(p);
  await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
  await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(1800);
  const now = Date.now();
  const seed = {
    'users/1111': { number: 1111, name: 'Alice', bio: 'hi', email: 'a@x.com', emailVerified: true, lastSeen: now, dob: '1990-01-01' },
    'users/2222': { number: 2222, name: 'Bob Builder', lastSeen: now }, 'users/3333': { number: 3333, name: 'Carol', lastSeen: now }, 'users/4444': { number: 4444, name: 'Stranger', lastSeen: now },
    'conversations/dm_1111_2222': { key: 'dm_1111_2222', type: 'dm', participants: [1111, 2222], memberSet: { 1111: true, 2222: true }, messages: { m1: { sender: 2222, from: 2222, text: 'pizza tonight?', time: now - 60000, id: 'm1' }, m2: { sender: 1111, from: 1111, text: 'yes <b>please</b>', time: now - 30000, id: 'm2' } } },
    'conversations/grp_one': { key: 'grp_one', type: 'group', name: 'Friday crew', participants: [1111, 2222, 3333], members: [1111, 2222, 3333], memberSet: { 1111: true, 2222: true, 3333: true }, owner: 1111, messages: { g1: { sender: 3333, from: 3333, text: 'pizza at seven', time: now - 20000, id: 'g1' } } },
    'conversations/dm_1111_4444': { key: 'dm_1111_4444', type: 'dm', participants: [1111, 4444], memberSet: { 1111: true, 4444: true }, messages: { r1: { sender: 4444, from: 4444, text: 'pizza spam from a stranger', time: now - 10000, id: 'r1' } } },
    ...extra };
  await p.evaluate(async ({ seed, who }) => {
    // Everyone else has signed in before, so they have an encryption key. Seed `pubkey: null` for someone who hasn't.
    for (const [path, u] of Object.entries(seed)) {
      if (!/^users\/\d+$/.test(path) || !u || u.number === who) continue;
      if (u.pubkey === undefined) u.pubkey = JSON.stringify(await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey'])).publicKey));
      else if (u.pubkey === null) delete u.pubkey;
    }
    __fake.seed(seed); await loadFeatureFlags(); // read once at start-up, before this data was here
    await firebase.auth().signInWithCustomToken('x.' + btoa(JSON.stringify({ uid: 'u' + who, claims: { number: String(who) } })) + '.y');
    window.me = { number: who, name: seed['users/' + who].name, emailVerified: true };
    try { saveStorage(); } catch (e) {} try { closeModal('setup-modal'); } catch (e) {}
    document.getElementById('landing-page').style.display = 'none'; document.getElementById('shell').style.display = '';
    const t = document.getElementById('tutorial-overlay'); if (t) t.style.display = 'none';
    document.querySelectorAll('.overlay.visible').forEach(o => o.classList.remove('visible'));
    try { renderMyCard(); renderSidebar(); } catch (e) {} try { launched = false; } catch (e) {}
  }, { seed, who });
  await p.evaluate(() => { window._devKeyAllowReal = window.devKeyAllow; window.devKeyAllow = async () => true; });
  await p.evaluate(() => launch()).catch(e => errs.push('launch: ' + e.message)); await p.waitForTimeout(2200);
  await p.evaluate(() => { document.querySelectorAll('.overlay.visible').forEach(o => o.classList.remove('visible')); document.querySelectorAll('.tbr-dismiss').forEach(x => x.click()); });
  return { p, ctx, errs };
};
