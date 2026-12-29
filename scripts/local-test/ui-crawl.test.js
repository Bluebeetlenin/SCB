// Click-through sweep: logs in on the fake backend, then clicks every visible control on each main
// screen and inside every dialog it opens, and reports which control caused an uncaught error,
// unhandled rejection or CSP violation. Controls that end the session or wipe data are skipped.
// Run: node scripts/local-test/ui-crawl.test.js [--mobile] [--verbose]
const { chromium } = require('playwright'); const fs = require('fs'); const R = __dirname + '/'; const s = require(R + 'serve');
const MOBILE = process.argv.includes('--mobile'), VERBOSE = process.argv.includes('--verbose');
const SKIP = /sign\s*out|log\s*out|delete (my )?account|delete all|wipe|erase|reset (everything|all)|clear all|deactivate|release #|ban\b|unban|block all/i;
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext(MOBILE ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, permissions: ['camera', 'microphone'] } : { viewport: { width: 1280, height: 800 }, permissions: ['camera', 'microphone'] });
  const p = await ctx.newPage(); let current = 'startup'; const errs = [];
  const note = t => { if (/Failed to load resource|net::ERR|ERR_FAILED|favicon|unknown error occurred when fetching the script/.test(t)) return; errs.push({ at: current, text: t.slice(0, 220) }); };
  p.on('pageerror', e => note('pageerror: ' + e.message));
  p.on('console', m => { const t = m.text(); if (m.type() === 'error' || /violates|unhandled rejection/i.test(t)) note('console: ' + t); });
  p.on('dialog', d => d.dismiss().catch(() => {})); p.on('popup', x => x.close().catch(() => {}));
  await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); localStorage.setItem('cc_tutorial_done', '1'); } catch (e) {} window.open = () => null; });
  await s.install(p, { 'firebase-app-compat': fs.readFileSync(R + 'fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
  await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(2000);

  const now = Date.now(), msgs = {};
  ['Hi there', 'how are you doing today?', 'https://example.com a link', 'ok', '😂😂', 'See you tomorrow'].forEach((t, i) => { msgs['m' + i] = { sender: i % 2 ? 1111 : 2222, from: i % 2 ? 1111 : 2222, text: t, time: now - (6 - i) * 60000, id: 'm' + i, ...(i === 0 ? { reactions: { '👍': [1111] } } : {}) }; });
  const gm = { g1: { sender: 3333, from: 3333, text: 'Welcome to the group', time: now - 30000, id: 'g1' } };
  const seed = {
    'users/1111': { number: 1111, name: 'Alice', bio: 'hi', email: 'a@x.com', emailVerified: true, lastSeen: now, dob: '1990-01-01' },
    'users/2222': { number: 2222, name: 'Bob Builder', bio: 'I build things', lastSeen: now },
    'users/3333': { number: 3333, name: 'Carol', lastSeen: now - 86400000 },
    'conversations/dm_1111_2222': { key: 'dm_1111_2222', type: 'dm', participants: [1111, 2222], memberSet: { 1111: true, 2222: true }, messages: msgs },
    'conversations/grp_one': { key: 'grp_one', type: 'group', name: 'Friday crew', participants: [1111, 2222, 3333], memberSet: { 1111: true, 2222: true, 3333: true }, owner: 1111, messages: gm },
  };
  await p.evaluate(async seed => {
    __fake.seed(seed);
    await firebase.auth().signInWithCustomToken('x.' + btoa(JSON.stringify({ uid: 'u1111', claims: { number: '1111' } })) + '.y');
    window.me = { number: 1111, name: 'Alice', emailVerified: true };
    try { saveStorage(); } catch (e) {} try { closeModal('setup-modal'); } catch (e) {}
    document.getElementById('landing-page').style.display = 'none'; document.getElementById('shell').style.display = '';
    const t = document.getElementById('tutorial-overlay'); if (t) t.style.display = 'none';
    document.querySelectorAll('.overlay.visible').forEach(o => o.classList.remove('visible'));
    try { renderMyCard(); renderSidebar(); } catch (e) {} try { launched = false; } catch (e) {}
  }, seed);
  current = 'launch'; await p.evaluate(() => launch()).catch(e => note('launch: ' + e.message)); await p.waitForTimeout(2500);

  const reset = async () => { await p.evaluate(() => {
    try { if (typeof meetingState !== 'undefined' && meetingState) leaveMeeting(); } catch (e) {}
    document.querySelectorAll('.overlay.visible').forEach(o => o.classList.remove('visible')); document.querySelectorAll('.tbr-dismiss').forEach(x => x.click());
    try { if (typeof closeAllModals === 'function') closeAllModals(); } catch (e) {} }).catch(() => {}); };
  // Marks every visible, enabled control and returns what each one is.
  const mark = scope => p.evaluate(scope => {
    const root = scope ? document.querySelector(scope) : document; if (!root) return [];
    const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.disabled; };
    const out = []; let n = 0;
    const list = new Set(root.querySelectorAll('button, [data-act], [role="button"], [role="tab"], .nav-item, summary, label.toggle, .tab, a[href^="#"], input[type="checkbox"], select'));
    root.querySelectorAll('div, span, li, img, svg, i, td, p').forEach(e => { if (getComputedStyle(e).cursor === 'pointer' && !e.closest('button, [data-act], a, [role="button"]')) list.add(e); });
    [...list].forEach(e => {
      if (!vis(e) || e.type === 'file' || e.closest('#landing-page') && getComputedStyle(document.getElementById('landing-page')).display === 'none') return;
      const id = 'c' + (n++); e.setAttribute('data-crawl', id);
      out.push({ id, label: ((e.getAttribute('aria-label') || e.title || e.innerText || e.id || e.className || e.tagName) + '').replace(/\s+/g, ' ').trim().slice(0, 50), act: e.getAttribute('data-act') || '', elId: e.id || '' });
    }); return out; }, scope);
  let clicks = 0, skipped = 0; const budget = MOBILE ? 500 : 700; const clicked = new Set();
  async function crawl(name, scope, depth) {
    const items = await mark(scope);
    for (const it of items) {
      if (clicks >= budget) return;
      const key = it.act || it.elId || it.label; if (clicked.has(name + '|' + key)) continue; clicked.add(name + '|' + key);
      if (SKIP.test(it.label) || SKIP.test(it.act)) { skipped++; continue; }
      current = name + ' > ' + (it.label || it.act || it.id) + (it.act ? ' [' + it.act + ']' : '');
      const before = errs.length; clicks++;
      await p.evaluate(id => { const e = document.querySelector('[data-crawl="' + id + '"]'); if (e) e.click ? e.click() : e.dispatchEvent(new MouseEvent('click', { bubbles: true })); }, it.id).catch(e => note('click: ' + e.message));
      await p.waitForTimeout(110);
      const open = await p.evaluate(() => { const o = [...document.querySelectorAll('.overlay.visible')].pop(); return o ? '#' + o.id : ''; }).catch(() => '');
      if (open && depth < 1) { await crawl(name + ' > ' + (it.label || it.act), open, depth + 1); }
      await reset(); if (VERBOSE && errs.length > before) console.log('   error after: ' + current);
    }
  }
  const screens = [['home', async () => { await p.evaluate(() => { try { goHome && goHome(); } catch (e) {} }); }],
    ['chat (1:1)', async () => { await p.evaluate(() => { const c = contacts.find(x => x && x.key === 'dm_1111_2222') || contacts.find(x => x && Number(x.number) === 2222); if (c) openChat(c); }); }],
    ['chat (group)', async () => { await p.evaluate(() => { const c = contacts.find(x => x && x.key === 'grp_one'); if (c) openChat(c); }); }]];
  for (const [name, go] of screens) { current = name; await reset(); await go().catch(e => note(name + ': ' + e.message)); await p.waitForTimeout(900); await reset(); await crawl(name, '', 0); }

  console.log('clicked ' + clicks + ' controls on ' + screens.length + ' screens' + (MOBILE ? ' (phone)' : ' (desktop)') + ', skipped ' + skipped + ' that end the session or wipe data');
  const uniq = new Map(); for (const e of errs) { const k = e.text.replace(/\?v=\w+/g, ''); if (!uniq.has(k)) uniq.set(k, e); }
  ok(uniq.size === 0, 'no uncaught errors, unhandled rejections or CSP violations while clicking' + (uniq.size ? ' (' + uniq.size + ' distinct)' : ''));
  for (const e of [...uniq.values()].slice(0, 15)) console.log('    - ' + e.text + '\n        first seen at: ' + e.at);
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
