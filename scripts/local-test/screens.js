// Device emulator: loads the real app at the true size, pixel ratio, touch and user agent of
// real phones, tablets and desktops (Playwright's own device list + common desktop sizes).
// Per device: screenshots (home, chat, dialog), a layout report, and one contact sheet.
//
//   node scripts/local-test/screens.js [outDir] [dark|light] [filter] [--lang=de] [--stress]
//   node scripts/local-test/screens.js out dark iPhone      (only devices whose name has "iPhone")
//   --lang=<code>  run in that language (ar, ur = right-to-left)
//   --stress       long names, a 40-member group, unbroken long words, emoji and RTL text
// On touch devices it also opens the composer with an on-screen keyboard (viewport shrunk to 55%).
//
// Exit code 1 when any device has a page error or sideways scroll.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const R = __dirname + '/';
const s = require(R + 'serve');

const FLAGS = process.argv.slice(2).filter(a => a.startsWith('--'));
const POS = process.argv.slice(2).filter(a => !a.startsWith('--'));
const LANG = (FLAGS.find(f => f.startsWith('--lang=')) || '').slice(7) || 'en';
const STRESS = FLAGS.includes('--stress');
const OUT = path.resolve(POS[0] || 'screens-out');
const SCHEME = POS[1] === 'light' ? 'light' : 'dark';
const FILTER = (POS[2] || '').toLowerCase();

const REAL = ['iPhone SE', 'iPhone 14', 'iPhone 14 Pro Max', 'Pixel 7', 'Galaxy S9+', 'iPhone 14 landscape', 'iPad Mini', 'iPad Pro 11'];
const DESKTOPS = [
  { name: 'Laptop 1366x768', viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
  { name: 'Desktop 1920x1080', viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  { name: 'MacBook 1440x900 @2x', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
];
const LIST = REAL.map(n => ({ name: n, ...devices[n] })).concat(DESKTOPS).filter(d => d.viewport && d.name.toLowerCase().includes(FILTER));

const MIN_TAP = 32; // px; flags smaller touch targets (Apple 44, Google 48 are ideal)

async function run(dev) {
  const slug = dev.name.replace(/[^a-z0-9]+/gi, '_');
  const { defaultBrowserType, ...opts } = dev; delete opts.name;
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...opts, colorScheme: SCHEME });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && /violates|Uncaught/.test(m.text())) errs.push(m.text().slice(0, 140)); });
  await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); localStorage.setItem('cc_tutorial_done', '1'); } catch (e) {} });
  await s.install(p, { 'firebase-app-compat': fs.readFileSync(R + 'fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
  await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' });
  await p.waitForTimeout(2000);
  const shots = {};
  const shot = async k => { const f = `${slug}_${k}.png`; await p.screenshot({ path: path.join(OUT, f) }); shots[k] = f; };
  await shot('0_landing');

  const now = Date.now();
  const msgs = {};
  ['Hi there', 'how are you doing today?', 'Check this out, it is a much longer message that should wrap onto a few lines so we can see how bubbles behave on a narrow screen', 'ok', '😂😂', 'See you tomorrow']
    .forEach((t, i) => { msgs['m' + i] = { sender: i % 2 ? 1111 : 2222, from: i % 2 ? 1111 : 2222, text: t, time: now - (6 - i) * 60000, id: 'm' + i }; });
  const seed = {
    'users/1111': { number: 1111, name: 'Alice', bio: 'hi', email: 'a@x.com', emailVerified: true, lastSeen: now },
    'users/2222': { number: 2222, name: 'Bob Builder', bio: 'I build things', lastSeen: now },
    'users/3333': { number: 3333, name: 'Carol', lastSeen: now - 86400000 },
    'conversations/dm_1111_2222': { key: 'dm_1111_2222', type: 'dm', participants: [1111, 2222], memberSet: { 1111: true, 2222: true }, messages: msgs },
    'conversations/dm_1111_3333': { key: 'dm_1111_3333', type: 'dm', participants: [1111, 3333], memberSet: { 1111: true, 3333: true }, messages: { m1: { sender: 3333, from: 3333, text: 'Are we still on for Friday?', time: now - 3600000, id: 'm1' } } },
  };
  if (STRESS) {
    const long = 'Bartholomew-Maximilian Featherstonehaugh-Cholmondeley the Third of Westminster';
    seed['users/2222'].name = long;
    seed['users/3333'].name = 'محمد عبد الرحمن بن عبد العزيز آل سعود';
    const m = seed['conversations/dm_1111_2222'].messages;
    m.s1 = { sender: 2222, from: 2222, text: 'https://example.com/' + 'a'.repeat(120), time: now - 50000, id: 's1' };
    m.s2 = { sender: 2222, from: 2222, text: 'Supercalifragilisticexpialidocious'.repeat(5), time: now - 40000, id: 's2' };
    m.s3 = { sender: 1111, from: 1111, text: 'مرحبا كيف حالك اليوم؟ هذه رسالة طويلة جدا لاختبار الاتجاه من اليمين إلى اليسار في الفقاعة', time: now - 30000, id: 's3' };
    m.s4 = { sender: 2222, from: 2222, text: '👨‍👩‍👧‍👦🏳️‍🌈🇯🇵 ' + 'line\n'.repeat(12), time: now - 20000, id: 's4' };
    const members = {}, parts = [1111];
    members[1111] = true;
    for (let i = 0; i < 40; i++) { const n = 5000 + i; seed['users/' + n] = { number: n, name: 'Member number ' + i + ' with a long display name', lastSeen: now }; members[n] = true; parts.push(n); }
    seed['conversations/grp_stress'] = { key: 'grp_stress', type: 'group', name: 'The extremely long group name that keeps going and going for testing', participants: parts, memberSet: members, owner: 1111, messages: { g1: { sender: 5001, from: 5001, text: 'hello group', time: now - 10000, id: 'g1' } } };
  }
  await p.evaluate(async seed => {
    __fake.seed(seed);
    await firebase.auth().signInWithCustomToken('x.' + btoa(JSON.stringify({ uid: 'u1111', claims: { number: '1111' } })) + '.y');
    window.me = { number: 1111, name: 'Alice', emailVerified: true };
    try { saveStorage(); } catch (e) {}
    try { closeModal('setup-modal'); } catch (e) {}
    document.getElementById('landing-page').style.display = 'none';
    document.getElementById('shell').style.display = '';
    const t = document.getElementById('tutorial-overlay'); if (t) t.style.display = 'none';
    document.querySelectorAll('.overlay.visible').forEach(o => o.classList.remove('visible'));
    try { renderMyCard(); renderSidebar(); } catch (e) {}
    try { launched = false; } catch (e) {}
  }, seed);
  await p.evaluate(() => launch()).catch(e => errs.push('launch: ' + e.message));
  await p.waitForTimeout(3000);
  const clear = () => p.evaluate(() => { document.querySelectorAll('.overlay.visible').forEach(o => o.classList.remove('visible')); document.querySelectorAll('.tbr-dismiss').forEach(x => x.click()); });
  if (LANG !== 'en') { await p.evaluate(c => setLanguage(c), LANG).catch(e => errs.push('lang: ' + e.message)); await p.waitForTimeout(1500); }
  await clear();
  await shot('1_home');
  const m1 = await metrics(p, dev);

  await p.evaluate(() => { const c = contacts.find(x => x && Number(x.number) === 2222) || contacts.find(x => x && x.key === 'dm_1111_2222'); if (c) openChat(c); });
  await p.waitForTimeout(1500);
  await clear();
  await shot('2_chat');
  const m2 = await metrics(p, dev);

  let mk = null;
  if (dev.hasTouch) {
    // on-screen keyboard: browsers shrink the visible area; the composer must stay visible and not overlap the header
    const v = dev.viewport;
    await p.setViewportSize({ width: v.width, height: Math.round(v.height * 0.55) });
    await p.evaluate(() => { const tt = document.getElementById('toast'); if (tt) tt.style.display = 'none'; const i = document.getElementById('msg-input'); if (i) i.focus(); });
    await p.waitForTimeout(500);
    await shot('2b_keyboard');
    mk = await p.evaluate(() => {
      const vh = window.innerHeight, q = id => document.getElementById(id);
      const inp = q('msg-input'), hd = q('chat-header');
      const ri = inp && inp.getBoundingClientRect(), rh = hd && hd.getBoundingClientRect();
      const parts = ['chat-header', 'compose-actions', 'compose-input-row'].map(id => { const e = q(id), r = e && e.getBoundingClientRect(); return r ? id.replace('compose-', '') + ' y' + Math.round(r.y) + ' h' + Math.round(r.height) : id + ' none'; }).join(', ');
      return { vh, parts, inputVisible: !!ri && ri.top >= 0 && ri.bottom <= vh + 1, headerVisible: !!rh && rh.bottom > 0, overlap: !!ri && !!rh && ri.top < rh.bottom, msgsH: Math.round((q('messages') || q('chat-messages') || { getBoundingClientRect: () => ({ height: -1 }) }).getBoundingClientRect().height) };
    });
    await p.setViewportSize({ width: v.width, height: v.height });
    await p.waitForTimeout(300);
  }
  await p.evaluate(() => { try { openModal('add-modal'); } catch (e) {} });
  await p.waitForTimeout(500);
  await shot('3_dialog');
  const m3 = await metrics(p, dev);

  await b.close();
  const rows = [['home', m1], ['chat', m2], ['dialog', m3]].map(([k, m]) => ({ screen: k, ...m }));
  return { dev, slug, shots, rows, errs, mk };
}

async function metrics(p, dev) {
  return p.evaluate(({ touch, minTap }) => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0 && !e.closest('[hidden],[aria-hidden="true"]'); };
    const label = e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.tagName === 'BUTTON' && e.textContent.trim() ? '[' + e.textContent.trim().slice(0, 18) + ']' : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : ''));
    const out = [];
    document.querySelectorAll('body *').forEach(e => {
      if (!vis(e)) return;
      const r = e.getBoundingClientRect();
      // visible content that sits past the right/left edge of the screen (skip things clipped by a scrolling parent)
      if (r.right > vw + 1 || r.left < -1) {
        let clipped = false;
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o !== 'visible') { const ar = a.getBoundingClientRect(); if (ar.right <= vw + 1 && ar.left >= -1) { clipped = true; break; } } }
        const pos = getComputedStyle(e).position;
        if (!clipped && pos !== 'fixed' || (!clipped && r.left < vw)) out.push(label(e) + ` (${Math.round(r.left)}..${Math.round(r.right)})`);
      }
    });
    const small = touch ? [...document.querySelectorAll('button,a[href],[role=button],input,select,.icon-btn,[data-act]')].filter(e => vis(e) && !e.closest('#top-banner-stack')).map(e => ({ e, r: e.getBoundingClientRect() })).filter(x => x.r.width < minTap || x.r.height < minTap).map(x => label(x.e) + ` ${Math.round(x.r.width)}x${Math.round(x.r.height)}`) : [];
    return { vw, vh, scrollX: document.documentElement.scrollWidth - vw, outside: [...new Set(out)].slice(0, 6), smallTaps: [...new Set(small)].slice(0, 8), smallCount: small.length };
  }, { touch: !!dev.hasTouch, minTap: MIN_TAP });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  for (const d of LIST) { try { results.push(await run(d)); } catch (e) { results.push({ dev: d, slug: d.name, shots: {}, rows: [], errs: ['crashed: ' + e.message] }); } }

  // report
  let bad = 0;
  console.log(`Device emulator · ${SCHEME} · ${LANG}${STRESS ? ' · stress' : ''} · ${results.length} devices\n`);
  for (const r of results) {
    const d = r.dev, v = d.viewport;
    const sx = Math.max(0, ...r.rows.map(x => x.scrollX));
    const issues = [];
    if (r.errs.length) issues.push('errors: ' + r.errs.slice(0, 2).join(' | '));
    if (sx > 0) issues.push('sideways scroll ' + sx + 'px');
    r.rows.forEach(x => { if (x.outside.length) issues.push(`${x.screen}: past edge → ${x.outside.join(', ')}`); });
    if (r.mk && (!r.mk.inputVisible || r.mk.overlap)) issues.push(`keyboard open: composer ${r.mk.inputVisible ? 'visible' : 'HIDDEN'}${r.mk.overlap ? ', overlaps header' : ''} (message area ${r.mk.msgsH}px; ${r.mk.parts})`);
    else if (r.mk && r.mk.msgsH >= 0 && r.mk.msgsH < 120) issues.push(`keyboard open: message area only ${r.mk.msgsH}px`);
    const taps = r.rows.find(x => x.smallCount);
    if (taps) issues.push(`small taps (${taps.screen}, ${taps.smallCount}): ${taps.smallTaps.slice(0, 4).join(', ')}`);
    const hard = r.errs.length || sx > 0;
    if (hard) bad++;
    console.log(`${hard ? 'FAIL' : issues.length ? 'WARN' : 'OK  '} ${d.name} ${v.width}x${v.height} @${d.deviceScaleFactor}x${d.hasTouch ? ' touch' : ''}`);
    issues.forEach(i => console.log('       ' + i));
  }

  // contact sheet: every device, 4 screens in a row, drawn at true relative proportions (same scale, 0.3 px per CSS px)
  const K = 0.3; // overview scale; open the single screenshots for detail
  const cells = results.map(r => {
    const v = r.dev.viewport;
    const imgs = ['0_landing', '1_home', '2_chat', '2b_keyboard', '3_dialog'].filter(k => r.shots[k]).map(k => `<img src="file://${path.join(OUT, r.shots[k])}" style="width:${Math.round(v.width * K)}px;height:${Math.round(v.height * K)}px;border:1px solid #666;border-radius:6px">`).join('');
    return `<div style="margin:0 0 18px"><div style="font:600 14px sans-serif;margin:0 0 6px">${r.dev.name} <span style="font-weight:400;color:#aaa">${v.width}×${v.height} @${r.dev.deviceScaleFactor}x</span></div><div style="display:flex;gap:8px;align-items:flex-start">${imgs}</div></div>`;
  }).join('');
  const sheet = path.join(OUT, 'contact-sheet.html');
  fs.writeFileSync(sheet, `<body style="margin:0;padding:16px;background:#0b0d10;color:#eee;display:inline-block">${cells}</body>`);
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1700, height: 800 } });
  await pg.goto('file://' + sheet);
  await pg.waitForTimeout(800);
  await pg.screenshot({ path: path.join(OUT, 'contact-sheet.png'), fullPage: true });
  await b.close();
  console.log(`\nScreenshots + contact-sheet.png in ${OUT}`);
  process.exit(bad ? 1 : 0);
})();
