// Direct tests for three files that had none: js/auth/sign-in.js (Google token handling, email gate),
// js/core/diagnostics.js (_runSCBChecks) and js/ui/buttons.js (_unreadMessages, markAllRead, "Mark all as read" bar).
// Real Google sign-in cannot be run here; this covers our side with forged tokens.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  // ---- sign-in.js
  const r = await p.evaluate(() => {
    const out = {}; const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const jwt = c => 'h.' + enc(c) + '.s'; const ok = { aud: GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com', sub: '123', exp: Math.floor(Date.now() / 1000) + 3600, name: 'Zoë Ünï', email: 'z@x.com' };
    out.good = decodeGoogleIdToken(jwt(ok)); out.alt = !!decodeGoogleIdToken(jwt({ ...ok, iss: 'accounts.google.com' }));
    out.wrongAud = decodeGoogleIdToken(jwt({ ...ok, aud: 'other' })); out.wrongIss = decodeGoogleIdToken(jwt({ ...ok, iss: 'evil.com' }));
    out.expired = decodeGoogleIdToken(jwt({ ...ok, exp: 1 })); out.noSub = decodeGoogleIdToken(jwt({ ...ok, sub: '' }));
    out.garbage = [decodeGoogleIdToken('x'), decodeGoogleIdToken(null), decodeGoogleIdToken(123), decodeGoogleIdToken('a.!!!.c'), decodeGoogleIdToken('a.' + btoa('[]') + '.c')];
    out.configured = googleSignInConfigured(); out.verifyCfg = googleVerifyConfigured(); out.gsi = googleGsiLoaded();
    const old = { createdAt: new Date('2026-01-01').getTime(), emailVerified: false }, fresh = { createdAt: new Date('2026-12-01').getTime(), emailVerified: false };
    out.gateOld = needsEmailVerification(old); out.gateFresh = needsEmailVerification(fresh); out.gateVerified = needsEmailVerification({ ...fresh, emailVerified: true }); out.gateNull = needsEmailVerification(null);
    out.fns = ['verifyGoogleCredential', 'handleGoogleCredentialResponse', 'googleAuthenticate', 'cancelGoogleSignup', 'linkGoogleToCurrentAccount', 'disconnectGoogleAccount', 'renderConnectedAccounts', 'hydrateConnectedAccountsFromRecord', 'openSyntaxLinkModal', 'submitSyntaxLink', 'disconnectSyntaxAccount', 'initGoogleSignIn', 'renderGoogleButton', 'whenGoogleIdentityReady', 'ensureGoogleInitialized'].filter(n => typeof window[n] !== 'function');
    return out; });
  t('valid Google token decodes, non-ASCII name kept', r.good && r.good.name === 'Zoë Ünï' && r.good.sub === '123', JSON.stringify(r.good));
  t('"accounts.google.com" issuer also accepted', r.alt, '');
  t('token for another app is refused', r.wrongAud === null, ''); t('token from another issuer is refused', r.wrongIss === null, '');
  t('expired token is refused', r.expired === null, ''); t('token without a subject is refused', r.noSub === null, '');
  t('garbage tokens never throw and return null', r.garbage.every(x => x === null), JSON.stringify(r.garbage));
  t('Google configured flag true, GSI script not loaded in test', r.configured === true && r.gsi === false, JSON.stringify([r.configured, r.gsi]));
  t('email gate: old account free, new unverified gated, verified and null free', r.gateOld === false && r.gateFresh === true && r.gateVerified === false && r.gateNull === false, JSON.stringify([r.gateOld, r.gateFresh, r.gateVerified, r.gateNull]));
  t('every Google/Syntax link function exists', r.fns.length === 0, r.fns.join(','));
  // ---- diagnostics: the call library has no script tag until a call starts
  const cd = await p.evaluate(() => {
    const c = SCB_CHECKS.find(x => x.id === 'cdn.tags_match_pins');
    const pin = SCB_SRI_PINS.find(x => x.id === 'livekit');
    const now = c.run(); const real = pin.hash; pin.hash = 'sha384-wrong'; const wrong = c.run(); pin.hash = real;
    const sent = []; const ref = fbdb.ref.bind(fbdb);
    fbdb.ref = path => path === 'errors' ? { push: v => { sent.push(v); return Promise.resolve(); } } : ref(path);
    _logError('T-NODETAIL', 'no detail'); fbdb.ref = ref;
    return { now, wrong, undef: Object.values(sent[0] || { x: undefined }).filter(v => v === undefined).length, sent: sent.length };
  });
  t('integrity check does not blame the call library before a call', !/livekit/.test(cd.now.detail), cd.now.detail);
  t('integrity check still catches a wrong call-library hash', cd.wrong.pass === false && /livekit/.test(cd.wrong.detail), JSON.stringify(cd.wrong));
  // ---- the Storage library is fetched only for a custom background
  // The test server drops the hashes for its stand-in libraries, so put back the ones written in the page.
  const tags = [...require('fs').readFileSync(require('path').join(__dirname, '../../SoCloudyBro.html'), 'utf8').matchAll(/<script[^>]*>/g)].map(x => [(x[0].match(/src="([^"]+)"/) || [])[1], (x[0].match(/integrity="([^"]+)"/) || [])[1]]).filter(x => x[0] && x[1]);
  const st = await p.evaluate(tags => {
    for (const s of document.querySelectorAll('script[src]')) { const x = tags.find(x => x[0] === s.src); if (x) s.setAttribute('integrity', x[1]); }
    const run = () => SCB_CHECKS.find(x => x.id === 'cdn.tags_match_pins').run(), pin = id => SCB_SRI_PINS.find(x => x.id === id);
    const now = run(); const tag = document.createElement('script'); tag.type = 'text/plain'; tag.src = pin('fb-storage').url; tag.integrity = 'sha384-wrong'; document.head.appendChild(tag);
    const bad = run(); tag.integrity = pin('fb-storage').hash; const good = run(); tag.remove();
    const db = [...document.querySelectorAll('script[src]')].find(s => s.src === pin('fb-db').url), hash = db.getAttribute('integrity'); db.removeAttribute('integrity'); const gone = run(); db.setAttribute('integrity', hash);
    return { now, bad, good, gone };
  }, tags);
  t('integrity check passes on a normal page', st.now.pass === true, st.now.detail);
  t('integrity check catches a Storage tag with a wrong hash', !st.bad.pass && /Storage/.test(st.bad.detail) && st.good.pass, JSON.stringify(st));
  t('integrity check catches a tag that lost its hash', !st.gone.pass && /Database/.test(st.gone.detail), JSON.stringify(st.gone));
  t('an error with no detail is saved without empty fields', cd.sent === 1 && cd.undef === 0, JSON.stringify([cd.sent, cd.undef]));
  // the verify path with the fake token and a verify endpoint that refuses: must fail closed, never sign in
  const v = await p.evaluate(async () => { const before = me && me.number; let res, thrown = null; try { res = await verifyGoogleCredential('not.a.jwt'); } catch (e) { thrown = String(e.message || e).slice(0, 80); } return { res: res === undefined ? null : (res && res.sub) || null, thrown, same: me && me.number === before }; });
  t('bad credential does not sign anyone in', v.res === null && v.same, JSON.stringify(v));
  // connected-accounts panel renders without error
  const ca = await p.evaluate(() => { try { hydrateConnectedAccountsFromRecord(); renderConnectedAccounts(); return true; } catch (e) { return String(e); } });
  t('connected accounts panel renders', ca === true, String(ca));
  // ---- diagnostics.js
  const d = await p.evaluate(async () => { const seen = []; const res = await _runSCBChecks((i, n, name) => seen.push([i, n, name])); return { n: res.length, total: SCB_CHECKS.length, progress: seen.length, shape: res.every(x => typeof x.pass === 'boolean' && x.id && x.name), failed: res.filter(x => !x.pass).map(x => x.id + ': ' + String(x.detail).slice(0, 80)) }; });
  t('_runSCBChecks runs every check and reports progress', d.n === d.total && d.progress === d.total && d.n > 10, JSON.stringify(d));
  t('every result has pass, id and name', d.shape, '');
  console.log('INFO ' + d.failed.length + ' of ' + d.n + ' browser checks report a problem in the fake-backend page' + (d.failed.length ? ': ' + d.failed.slice(0, 6).join(' | ') : ''));
  const thrown = await p.evaluate(async () => { SCB_CHECKS.push({ id: 'zz.boom', name: 'boom', cat: 'test', run() { throw new Error('x'); } }); const res = await _runSCBChecks(); SCB_CHECKS.pop(); const r = res.find(x => x.id === 'zz.boom'); return r && r.pass === false && /threw/i.test(r.detail); });
  t('a check that throws is reported, not fatal', thrown === true, '');
  t('SRI/self-header helpers exist', await p.evaluate(() => ['_scbFetchSelfHeaders', '_scbSha384Base64', '_checkSriPin', 'renderAdminDiagnosticsTab'].every(n => typeof window[n] === 'function')), '');
  const sha = await p.evaluate(async () => _scbSha384Base64(new TextEncoder().encode('abc').buffer));
  t('_scbSha384Base64 matches the known SHA-384 of "abc"', sha === 'ywB1P0WjXou1oD1pmsZQBycsMqsO3tFjGotgWkP/W+2AhgcroefMI1i67KE0yCWn', sha);
  // ---- buttons.js
  const u = await p.evaluate(async () => {
    const out = {}; out.before = _unreadMessages().length;
    const c = convoByKey('dm_1111_2222'); const now = Date.now();
    if (!Array.isArray(c.messages)) c.messages = Object.values(c.messages || {});
    ['u1', 'u2', 'u3'].forEach((id, i) => c.messages.push({ id, sender: 2222, text: 'hello ' + i, ts: now - 1000 * (i + 1), type: 'text' }));
    c.messages.push({ id: 'sd', sender: 2222, text: 'view once', ts: now, selfDestruct: true, type: 'text' });
    try { convosCache = convosCache; } catch (e) {} renderSidebar();
    const found = _unreadMessages(); out.after = found.length; out.hasSd = found.some(x => x.m.id === 'sd');
    out.bar = !!document.querySelector('#sb-list .sb-readbar'); out.barText = (document.querySelector('#sb-list .sb-readbar span') || {}).textContent || '';
    return out; });
  t('unread messages are counted', u.after >= u.before + 3, JSON.stringify(u));
  t('view-once messages stay unread', u.hasSd === false, '');
  t('"Mark all as read" bar shows with the count', u.bar && /unread/.test(u.barText), u.barText);
  const m = await p.evaluate(async () => { const n0 = _unreadMessages().length; markAllRead(); await new Promise(r => setTimeout(r, 300)); const n1 = _unreadMessages().length; return { n0, n1, bar: !!document.querySelector('#sb-list .sb-readbar'), toast: (document.body.innerText.match(/All caught up/) || [])[0] || null }; });
  t('markAllRead clears them and shows a toast', m.n1 === 0 && m.n0 > 0 && m.toast === 'All caught up', JSON.stringify(m));
  t('bar disappears once nothing is unread', m.bar === false, '');
  t('markAllRead with nothing unread does nothing', await p.evaluate(() => { markAllRead(); return true; }), '');
  t('no script errors', errs.length === 0, errs.join(' | '));
  await b.close(); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
