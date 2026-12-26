// Signing in with the account list closed to visitors: password, two-factor, Google and passkey all
// prove who the person is to the server first, then read the account.
// Run: node scripts/local-test/signin-first.test.js
const fs = require('fs'); const { chromium } = require('playwright'); const s = require('./serve');
let failed = 0; const ok = (c, m, extra) => { console.log((c ? '  PASS ' : '  FAIL ') + m + (c || extra === undefined ? '' : ' ' + JSON.stringify(extra))); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext(); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss().catch(() => {}));
  await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); localStorage.setItem('cc_tutorial_done', '1'); } catch (e) {} });
  await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
  await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(1800);
  await p.evaluate(async () => {
    __fake.seed({ 'users/2222': { number: 2222, name: 'Bob', email: 'b@x.com', emailVerified: true, googleSub: 'g-bob' } });
    await firebase.auth().signInAnonymously();
    // The new rules: nothing under users is readable without a signed-in account.
    const closed = { test: path => /^\/users(\/|$)/.test(path) && !(firebase.auth().currentUser && !firebase.auth().currentUser.isAnonymous) };
    __fake.deny.push(closed);
    // A stand-in for the server's routes.
    const real = window.fetch; window.__asked = [];
    window.__server = { status: 200 };
    const token = () => 'x.' + btoa(JSON.stringify({ uid: 'u2222', claims: { number: '2222' } })) + '.y';
    window.fetch = async (url, init) => {
      const route = String(url).split('?')[0].split('/').pop(), body = init && init.body ? JSON.parse(init.body) : {};
      const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
      if (route === 'hash-params') return json({});
      if (route === 'login-lookup') return json({ ok: true, number: body.email === 'b@x.com' ? 2222 : null });
      if (route === 'google-lookup') return json({ ok: true, number: body.credential === 'good' ? 2222 : null });
      if (route === 'passkey-options') return json({ credentialIds: [] });
      if (route === 'mint-token') {
        __asked.push(body);
        if (__server.status !== 200) return json({ error: 'no' }, __server.status);
        if (body.password !== undefined && body.password !== 'right-password') return json({ error: 'Invalid credentials' }, 401);
        if (__server.twofa && body.totpCode !== '123456') return json({ error: 'code', need2fa: true }, body.totpCode ? 401 : 403);
        return json({ token: token(), twoFa: __server.twofa ? 'verified' : 'not-required' });
      }
      return real(url, init);
    };
    window.__done = [];
    window.finishLogin = async u => { __done.push({ number: u.number, name: u.name }); };
    window._checkLoginRisk = async () => ({ risky: false });
    openModal('setup-modal'); switchAuthTab('login');
  });
  const attempt = (id, pwd, server = {}, byNumber = true) => p.evaluate(async ({ id, pwd, server, byNumber }) => {
    await scbDropSession(); __done.length = 0; __asked.length = 0; __server = Object.assign({ status: 200 }, server); _clearLoginRateLimit(id);
    loginByNumber = byNumber; document.getElementById('login-email').value = id; document.getElementById('login-password').value = pwd;
    document.getElementById('login-error').textContent = '';
    await submitLogin();
    return { done: __done.slice(), err: document.getElementById('login-error').textContent, asked: __asked.length, anon: firebase.auth().currentUser.isAnonymous,
      code: document.getElementById('login-2fa-view').offsetParent !== null };
  }, { id, pwd, server, byNumber });
  const shut = await p.evaluate(async () => { try { await getUsers(); return false; } catch (e) { return true; } });
  ok(shut, 'the account list is closed before sign-in');
  let r = await attempt('2222', 'right-password');
  ok(r.done[0] && r.done[0].number === 2222 && !r.anon && r.asked === 1, 'log in by number: one server check, then the account is read', r);
  r = await attempt('b@x.com', 'right-password', {}, false);
  ok(r.done[0] && r.done[0].number === 2222, 'log in by email', r);
  r = await attempt('2222', 'wrong-password');
  ok(!r.done.length && r.anon && /Incorrect/.test(r.err), 'a wrong password is refused and reads nothing', r);
  r = await attempt('2222', 'right-password', { status: 429 });
  ok(!r.done.length && /Too many/.test(r.err), 'a locked account says so', r);
  r = await attempt('2222', 'right-password', { status: 403 });
  ok(!r.done.length && /suspended/.test(r.err), 'a suspended account says so', r);
  r = await attempt('nobody@x.com', 'right-password', {}, false);
  ok(!r.done.length && /Incorrect/.test(r.err), 'an unknown email reads like a wrong password', r);
  r = await attempt('2222', 'right-password', { status: 500 });
  ok(!r.done.length && /didn't answer/.test(r.err), 'a server outage is reported as one, not as a wrong password', r);
  r = await attempt('2222', 'right-password', { twofa: true });
  ok(!r.done.length && r.anon && r.code, 'two-factor: the code is asked for before anything is read', r);
  r = await p.evaluate(async () => { document.getElementById('login-2fa-code').value = '000000'; await submit2faCode(); const bad = { done: __done.length, anon: firebase.auth().currentUser.isAnonymous };
    document.getElementById('login-2fa-code').value = '123456'; await submit2faCode(); return { bad, done: __done.slice(), err: document.getElementById('login-2fa-error').textContent }; });
  ok(r.bad.done === 0 && r.bad.anon, 'a wrong code gets nowhere', r);
  ok(r.done[0] && r.done[0].number === 2222 && r.done[0].name === 'Bob', 'the right code finishes the log-in', r);
  r = await p.evaluate(async () => { await scbDropSession(); __done.length = 0; __server = { status: 200 }; _loginGoogleCredential = 'good'; _loginRawPwd = null;
    await googleAuthenticate({ sub: 'g-bob', email: 'b@x.com', emailVerified: true }); return { done: __done.slice(), err: document.getElementById('login-error').textContent }; });
  ok(r.done[0] && r.done[0].number === 2222, 'Google sign-in', r);
  r = await p.evaluate(async () => { await scbDropSession(); __done.length = 0; _loginGoogleCredential = 'stranger';
    await googleAuthenticate({ sub: 'g-new', email: 'new@x.com', name: 'New', emailVerified: true }); return { done: __done.length, signup: !!_pendingGoogleSignup, anon: firebase.auth().currentUser.isAnonymous }; });
  ok(!r.done && r.signup && r.anon, 'an unknown Google account goes to sign-up', r);
  r = await p.evaluate(async () => { await scbDropSession(); return { lapsed: await scbSessionLapsed(2222) }; });
  ok(r.lapsed === true, 'a saved login with a lapsed session is noticed', r);
  ok(errs.length === 0, 'no errors' + (errs[0] ? ': ' + errs[0] : ''));
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
