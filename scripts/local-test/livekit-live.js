// Read-only check of the REAL LiveKit setup. It touches no accounts and no Firebase data.
//   node scripts/local-test/livekit-live.js [--url=https://socloudybro.vercel.app]
// 1. The token proxy: answers, scopes the token to one room, join-only (no admin), sane lifetime,
//    refuses bad room names and wrong methods, and only echoes our own origins for CORS.
// 2. The live CSP lets the page reach LiveKit and the proxy.
// 3. Two fake browsers (fake camera and mic) join one throwaway room "scb-audit-<random>" on the real
//    LiveKit cloud, see each other's audio and video, and leave. This uses a minute of LiveKit time.
// Never prints a token or key. Exit 1 on any failure. LIVEKIT_STRICT=1 turns "could not join" into a failure (used by the GitHub workflow).
const { chromium } = require('playwright'); const https = require('https'); const fs = require('fs'); const path = require('path');
const args = process.argv.slice(2); const u = args.find(a => a.startsWith('--url='));
const BASE = (u ? u.slice(6) : 'https://socloudybro.vercel.app').replace(/\/$/, '');
const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'js/core/encryption.js'), 'utf8');
const LK_URL = (src.match(/const LIVEKIT_URL\s*=\s*'([^']+)'/) || [])[1], PROXY = (src.match(/const LIVEKIT_TOKEN_ENDPOINT\s*=\s*'([^']+)'/) || [])[1];
let failed = 0, warned = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; }; const warn = m => { console.log('  WARN ' + m); warned++; };
function req(url, { method = 'GET', headers = {}, body } = {}) { return new Promise((res, rej) => { const r = https.request(url, { method, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, timeout: 20000, maxHeaderSize: 131072 }, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => res({ status: x.statusCode, headers: x.headers, body: d })); }); r.on('error', rej); r.on('timeout', () => r.destroy(new Error('timeout'))); if (body) r.write(JSON.stringify(body)); r.end(); }); }
const claims = t => { const p = t.split('.')[1]; return JSON.parse(Buffer.from(p, 'base64url').toString()); };
// When the proxy requires sign-in, the test account (SCB_NUMBER / SCB_PW) signs in on the live site.
// Identities are then that number with a suffix. Neither the password nor the token is printed.
let auth = {}, who = '', step = '';   // step names only: error text could echo the password
const id = n => (who ? who + '-' : '') + n;
const mint = (room, identity, origin = BASE) => req(PROXY, { method: 'POST', headers: { Origin: origin, ...auth }, body: { room, identity: /^audit-/.test(identity) ? id(identity) : identity, name: 'Audit' } });
async function signIn() {
  const { SCB_NUMBER: num, SCB_PW: pw } = process.env; if (!num || !pw) return;
  step = 'start the browser';
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext()).newPage();
    await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); localStorage.setItem('cc_tutorial_done', '1'); } catch (e) {} });
    step = 'open the site';
    await p.goto(BASE + '/SoCloudyBro.html', { waitUntil: 'load', timeout: 45000 });
    await p.waitForTimeout(3500);
    step = 'open the sign-in box';
    await p.evaluate(() => { document.getElementById('landing-page').style.display = 'none'; openModal('setup-modal'); if (typeof switchAuthTab === 'function') switchAuthTab('login'); if (typeof loginByNumber !== 'undefined' && !loginByNumber) toggleLoginMode(); });
    step = 'enter the account';
    await p.fill('#login-email', String(num)); await p.fill('#login-password', pw); await p.click('#login-btn');
    step = 'wait for the session';
    // Polled by hand: waitForFunction needs eval, which the site's CSP blocks.
    let got = null;
    for (let i = 0; i < 45 && !got; i++) {
      await p.waitForTimeout(1000);
      got = await p.evaluate(() => { const u = firebase.auth().currentUser; return (typeof me !== 'undefined' && me && me.number && u && !u.isAnonymous) ? String(me.number) : null; });
    }
    if (!got) throw new Error('no session');
    step = 'read the sign-in';
    auth = { Authorization: 'Bearer ' + await p.evaluate(() => firebase.auth().currentUser.getIdToken()) }; who = got;
  } finally { await b.close(); }
}

(async () => {
  console.log('LiveKit live check\n');
  try { await signIn(); } catch (e) { warn('could not sign in with the test account (stopped at: ' + step + ')'); }
  ok(!!LK_URL && !!PROXY, 'the app names a LiveKit address and a token proxy');
  const ROOM = 'scb-audit-' + Math.random().toString(36).slice(2, 10);

  console.log('\nthe token proxy');
  let t1;
  try { const r = await mint(ROOM, 'audit-a'); const j = JSON.parse(r.body); ok(r.status === 200 && j.status === 'ok' && !!j.token, 'a valid request gets a token'); t1 = j.token; } catch (e) { ok(false, 'the token proxy could not be reached: ' + e.message); }
  if (t1) {
    const c = claims(t1), v = c.video || {}; const life = c.exp - (c.nbf || c.iat || 0);
    ok(v.room === ROOM && c.sub === id('audit-a'), 'the token is for that room and that person only');
    if (c.roomConfig) ok(c.roomConfig.maxParticipants === 40, 'the token caps a meeting room at 40');
    else warn('the token carries no room size limit: the meeting guard with the limit is not deployed yet');
    ok(v.roomJoin === true && !v.roomAdmin && !v.roomCreate && !v.roomList && !v.roomRecord && !v.ingressAdmin, 'it can join but not administer, create, list or record');
    ok(life > 60 && life <= 86400, 'it expires within a day (lives ' + Math.round(life / 3600 * 10) / 10 + ' hours)');
    if (life > 12 * 3600) warn('tokens live longer than 12 hours');
  }
  const bad = [['../x', 'a path-like room'], ['a b', 'a room with a space'], ['x'.repeat(65), 'a 65 character room'], ['', 'an empty room']];
  for (const [room, label] of bad) { try { const r = await mint(room, 'audit-a'); let j = {}; try { j = JSON.parse(r.body); } catch (e) {} ok(!(r.status === 200 && j.token), 'refuses ' + label + ' (HTTP ' + r.status + ')'); } catch (e) { ok(false, 'refuses ' + label + ' (' + e.message + ')'); } }
  try { const r = await mint(ROOM, 'bad id!'); let j = {}; try { j = JSON.parse(r.body); } catch (e) {} ok(!(r.status === 200 && j.token), 'refuses a bad identity (HTTP ' + r.status + ')'); } catch (e) { ok(false, 'bad identity: ' + e.message); }
  try { const r = await req(PROXY, { method: 'GET' }); ok([401, 404, 405].includes(r.status), 'GET is refused (HTTP ' + r.status + ')'); } catch (e) { ok(false, 'GET: ' + e.message); }
  try { const r = await mint(ROOM, 'audit-a', 'https://evil.example.com'); ok(r.headers['access-control-allow-origin'] !== 'https://evil.example.com' && r.headers['access-control-allow-origin'] !== '*', 'another website is not allowed by CORS (' + (r.headers['access-control-allow-origin'] || 'no header') + ')'); } catch (e) { ok(false, 'CORS: ' + e.message); }
  try { const r = await mint(ROOM, 'audit-a', BASE); ok(r.headers['access-control-allow-origin'] === BASE, 'our own site is allowed by CORS'); } catch (e) { ok(false, 'CORS own: ' + e.message); }

  console.log('\nthe live page can reach it');
  try {
    const page = await req(BASE + '/SoCloudyBro.html', { headers: { 'Cache-Control': 'no-cache' } });
    const csp = page.headers['content-security-policy'] || ''; const dir = n => ((csp.split(';').map(x => x.trim()).find(x => x.startsWith(n + ' '))) || '');
    const lkHost = new URL(LK_URL.replace('wss:', 'https:')).hostname, proxyHost = new URL(PROXY).hostname;
    const cs = dir('connect-src'); const hostOk = (d, h, scheme) => new RegExp('(^|\\s)(' + scheme + '://)?(\\*\\.' + h.split('.').slice(1).join('\\.') + '|' + h.replace(/\./g, '\\.') + ')(\\s|$)').test(d);
    ok(hostOk(cs, lkHost, 'wss') || /wss:\/\/\*\.livekit\.cloud/.test(cs) || /\*\.livekit\.cloud/.test(cs), 'connect-src allows the LiveKit websocket (' + lkHost + ')');
    ok(cs.includes(proxyHost) || /\*\.workers\.dev/.test(cs), 'connect-src allows the token proxy');
    ok(/cdn\.jsdelivr\.net/.test(dir('script-src')), 'script-src allows the LiveKit SDK from jsdelivr');
    const lkSrc = fs.readFileSync(path.join(root, 'js/safety/family-meetings.js'), 'utf8');
    ok(/LIVEKIT_SDK_URL='[^']*livekit-client@[\d.]+\/dist\/livekit-client\.umd\.min\.js'/.test(lkSrc) && /LIVEKIT_SDK_SRI='sha384-/.test(lkSrc), 'the SDK script is pinned to an exact version with an integrity hash');
    ok(/microphone=\(self\)|microphone=\*|microphone=\(\)/.test(page.headers['permissions-policy'] || 'microphone=(self)') && !/camera=\(\)/.test(page.headers['permissions-policy'] || ''), 'the Permissions-Policy does not block camera or microphone');
  } catch (e) { ok(false, 'the live page could not be read: ' + e.message); }

  console.log('\ntwo people in one real room');
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const sdkTag = (fs.readFileSync(path.join(root, 'js/safety/family-meetings.js'), 'utf8').match(/https:\/\/cdn\.jsdelivr\.net\/npm\/livekit-client@[\d.]+\/dist\/livekit-client\.umd\.min\.js/) || [])[0];
    const mk = async name => {
      const ctx = await b.newContext({ permissions: ['camera', 'microphone'] }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
      await p.route('https://audit.local/', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>audit</title><script src="' + sdkTag + '"></script>' }));
      await p.goto('https://audit.local/', { waitUntil: 'load' }); await p.waitForFunction(() => !!window.LivekitClient, null, { timeout: 25000 });
      return { p, ctx, errs, name };
    };
    const A = await mk('a'), B = await mk('b');
    ok(true, 'the LiveKit SDK loads from its pinned address');
    const ta = JSON.parse((await mint(ROOM, 'audit-a')).body).token, tb = JSON.parse((await mint(ROOM, 'audit-b')).body).token;
    const join = (X, token) => X.p.evaluate(async ([url, token]) => {
      const LK = window.LivekitClient; const room = new LK.Room({ adaptiveStream: true, dynacast: true }); window.__room = room; window.__got = { audio: 0, video: 0, joined: [] };
      room.on(LK.RoomEvent.TrackSubscribed, t => { window.__got[t.kind]++; }); room.on(LK.RoomEvent.ParticipantConnected, p => window.__got.joined.push(p.identity));
      await Promise.race([room.connect(url, token), new Promise((_, rej) => setTimeout(() => rej(new Error('connect timeout')), 20000))]); const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      for (const t of s.getTracks()) await room.localParticipant.publishTrack(t); return true; }, [LK_URL, token]);
    let joined = false;
    try { await join(A, ta); await join(B, tb); joined = true; ok(true, 'both people connected to the real room and published camera and mic'); } catch (e) { if (process.env.LIVEKIT_STRICT) ok(false, 'the real room could not be joined (' + String(e.message).slice(0, 100) + ')'); else warn('NOT VERIFIED: the real room could not be joined from this machine (' + String(e.message).slice(0, 100) + '). A network that blocks LiveKit media ports (7881, UDP) looks exactly like this; run the check on a normal connection.'); }
    if (joined) try {
      await A.p.waitForFunction(() => window.__got && window.__got.audio >= 1 && window.__got.video >= 1, null, { timeout: 25000 });
      await B.p.waitForFunction(() => window.__got && window.__got.audio >= 1 && window.__got.video >= 1, null, { timeout: 25000 });
      ok(true, 'each person receives the other\'s audio and video');
      ok((await A.p.evaluate(() => window.__got.joined)).includes(id('audit-b')), 'the first person was told the second joined');
    } catch (e) { ok(false, 'both people connected, but audio and video did not reach the other person within 25 seconds'); }
    // A call room, to see the server itself apply the limit from the pass.
    if (joined) try {
      const call = 'VC-audit-' + Math.random().toString(36).slice(2, 10);
      const token = JSON.parse((await mint(call, 'audit-a')).body).token;
      const stream = claims(JSON.parse((await mint('ST-audit-' + Date.now().toString(36), 'audit-a')).body).token);
      if (stream.roomConfig) ok(stream.roomConfig.maxParticipants === 50, 'the pass caps a stream at ' + stream.roomConfig.maxParticipants);
      if (claims(token).roomConfig) {
        const C = await mk('a');
        await join(C, token);
        const max = await C.p.evaluate(() => window.__room.roomInfo && window.__room.roomInfo.maxParticipants);
        if (max) ok(max === 30, 'the meeting server holds a call room to ' + max + ' people');
        else warn('NOT VERIFIED: the SDK did not report the call room size limit');
        await C.p.evaluate(() => window.__room.disconnect());
      }
    } catch (e) { ok(false, 'a call room with a size limit could not be joined: ' + String(e.message).slice(0, 100)); }
    if (joined) try { await B.p.evaluate(() => window.__room.disconnect()); await A.p.waitForFunction(() => window.__room.remoteParticipants.size === 0, null, { timeout: 15000 }); ok(true, 'when one person leaves, the other sees them go'); } catch (e) { ok(false, 'a leaver was not noticed'); }
    try { await A.p.evaluate(() => window.__room.disconnect()); } catch (e) {}
    ok(A.errs.length + B.errs.length === 0, 'no uncaught errors in either browser' + ((A.errs[0] || B.errs[0]) ? ': ' + (A.errs[0] || B.errs[0]) : ''));
  } catch (e) { ok(false, 'the room test could not run: ' + String(e.message).slice(0, 160)); }
  await b.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed' + (warned ? ', ' + warned + ' warning' + (warned === 1 ? '' : 's') : '')); process.exit(failed ? 1 : 0);
})();
