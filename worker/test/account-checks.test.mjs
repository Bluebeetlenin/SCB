// Tests how the Worker proves who somebody is: sign-in, email, Google and codes.
// Run: node worker/test/account-checks.test.mjs
import './lib/etag.mjs';
import { createHash, generateKeyPairSync, createSign } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'scb-worker-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(join(here, '..', 'worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 't@t.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });

// ---- signing keys for test sign-in tokens (the Worker fetches the public half) ----
const fb = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...fb.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64u = b => Buffer.from(b).toString('base64url');
function token(over = {}, key = fb.privateKey, kid = 'k1') {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://securetoken.google.com/p', aud: 'p', iat: now - 5, exp: now + 3000, sub: 'u1', firebase: { sign_in_provider: 'custom' }, number: '1', email: 'parent@x.com', ...over };
  const h = b64u(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  const sig = createSign('RSA-SHA256').update(h + '.' + p).sign(key).toString('base64url');
  return h + '.' + p + '.' + sig;
}

const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const AUD = readFileSync(join(here, '..', 'worker.js'), 'utf8').match(/GOOGLE_CLIENT_ID\s*=\s*'([^']+)'/)[1];
function proof(email, sub = 's1') {
  const now = Math.floor(Date.now() / 1000), b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = b({ alg: 'RS256', kid: 'g1' }) + '.' + b({ iss: 'https://accounts.google.com', aud: AUD, sub, iat: now - 5, exp: now + 3000, email, email_verified: true });
  return body + '.' + createSign('RSA-SHA256').update(body).sign(google.privateKey).toString('base64url');
}
let db; const reset = (users, priv = {}) => { db = { users, users_private: priv, rate_limits: {} }; };
globalThis.fetch = async (url, init = {}) => {
  if (failOn && failOn.test(String(url))) return new Response('{}', { status: 503 });
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com' && u.pathname.includes('securetoken')) return json({ keys: [jwk] });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [{ ...google.publicKey.export({ format: 'jwk' }), kid: 'g1' }] });
  if (u.hostname === 'challenges.cloudflare.com') { const a = init.body.get('response'); return json({ success: a !== 'bad', hostname: a === 'elsewhere' ? 'evil.example' : 'socloudybro.vercel.app' }); }
  if (u.hostname === 'api.emailjs.com') { mailed = JSON.parse(init.body); return new Response('OK'); }
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1]; const m = init.method || 'GET';
    if (m === 'GET') return json(parent[last] ?? null);
    if (m === 'PUT') { parent[last] = JSON.parse(init.body); return json(parent[last]); }
    if (m === 'PATCH') { const patch = JSON.parse(init.body), node = parent[last] || (parent[last] = {}); for (const [k, v] of Object.entries(patch)) { if (v === null) delete node[k]; else node[k] = v; } return json(node); }
    if (m === 'DELETE') { delete parent[last]; return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
let mailed = null, failOn = null, extra = {};
const MAIL = { EMAILJS_SERVICE_ID: 's', EMAILJS_TEMPLATE_ID: 't', EMAILJS_PUBLIC_KEY: 'p', EMAILJS_PRIVATE_KEY: 'k' };
async function call(path, body, ip = '203.0.113.7') {
  const res = await worker.fetch(new Request('https://w.test' + path, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p', ...MAIL, ...extra });
  return { status: res.status, body: await res.json() };
}

let failed = 0, r; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const h = p => 's$' + createHash('sha256').update('s:' + p).digest('hex');
const acct = (n, x = {}) => ({ number: n, name: 'U' + n, createdAt: 1, pwd: h('right'), ...x });
const ago = min => Math.floor(Date.now() / 1000) - min * 60;
const as = (n, min = 1) => token({ number: String(n), email: '', auth_time: ago(min) });
async function code(email, ip) { const c = (await call('/send-otp', { email }, ip)).body.challenge; return { otpChallenge: c, otpCode: JSON.stringify(mailed).match(/(?<!\d)(\d{6})(?!\d)/)[1] }; }

console.log('approving a child');
const kid = { 2001: acct(2001, { parentalConsentStatus: 'pending', accountTier: 'child' }) };
for (const [why, user, priv] of [
  ['a 12-year-old', { accountTier: 'child' }, { birthdate: '2014-01-01' }],
  ['a child whose record claims "adult"', { accountTier: 'adult' }, { birthdate: '2014-01-01' }],
  ['a child profile', { accountTier: 'adult', childOf: 9 }, {}],
  ['an account with a linked parent', { accountTier: 'adult', linkedParent: 9 }, {}],
  ['an account of unknown age', {}, {}]]) {
  reset(structuredClone({ ...kid, 2002: acct(2002, user) }), { 2001: { parentEmail: 'second@x.com' }, 2002: priv });
  r = await call('/parent/decide', { idToken: as(2002), childNumber: 2001, decision: 'approved', googleCredential: proof('second@x.com') });
  ok(r.status === 403 && r.body.notAdult && db.users[2001].parentalConsentStatus === 'pending', why + ' cannot approve');
}
r = await call('/parent/decide', { idToken: as(2002), childNumber: 2001, decision: 'denied', googleCredential: proof('second@x.com') });
ok(r.status === 200, 'refusing an account needs no age');

console.log('when the database does not answer');
reset({ 3001: acct(3001, { pwd: undefined, createdAt: Date.now() }) }, { 3001: { pwd: h('right') } }); failOn = /users_private\/3001\/pwd/;
const st = []; for (let i = 0; i < 7; i++) st.push((await call('/mint-token', { number: 3001, password: 'right' })).status);
ok(st.every(s => s === 502), 'an unreadable password is "could not check", never "wrong"'); failOn = null;
r = await call('/mint-token', { number: 3001, password: 'right' }); ok(r.status === 200, 'and none of those tries counted');
failOn = /rate_limits/; r = await call('/mint-token', { number: 3001, password: 'right' }); failOn = null;
ok(r.status === 502 && !r.body.token, 'an unreadable try counter lets nobody in and does not say "too many"');

console.log('suspended accounts');
reset({ 7001: acct(7001, { banned: true }) });
ok((await call('/mint-token', { number: 7001, password: 'wrong' })).status === 401, 'a wrong password does not reveal a suspension');
ok((await call('/mint-token', { number: 7001, password: 'right' })).status === 403, 'the right password does, and still gives no sign-in');

console.log('security answers');
const q = { secQuestions: [{ q: 'food', hash: h('pizza') }, { q: 'city', hash: h('london') }] };
reset({ 6001: acct(6001, q) }); let judged = 0;
for (let i = 0; i < 30; i++) if ((await call('/mint-token', { number: 6001, secAnswers: ['g' + i, 'x'], ...(i % 2 ? { googleCredential: '' } : {}) }, '198.51.100.' + i)).status === 401) judged++;
ok(judged <= 5, 'five guesses a day, from any number of connections (' + judged + ')');
ok((await call('/mint-token', { number: 6001, password: 'right' }, '192.0.2.4')).status === 200, 'the password still works after that');
reset({ 6001: acct(6001, q) }); const good = []; for (let i = 0; i < 8; i++) good.push((await call('/mint-token', { number: 6001, secAnswers: ['pizza', 'london'] })).status);
ok(good.every(s => s === 200), 'right answers are not counted');

console.log('claiming an email');
reset({ 4001: acct(4001), 4002: acct(4002) }, { 4001: { email: 'owner@x.com' } });
r = await call('/account/email', { idToken: as(4001), googleCredential: proof('owner@x.com') });
ok(r.status === 200 && r.body.proved && db.account_proofs[4001].email === 'owner@x.com' && db.users[4001].emailVerified === true, 'an address Google vouches for is saved as confirmed');
db.users_private[4002] = { email: 'owner@x.com' }; r = await call('/login-lookup', { email: 'owner@x.com' });
ok(r.body.number === 4001, 'somebody typing in that address does not stop its owner signing in');
r = await call('/account/email', { idToken: as(4002), email: 'owner@x.com' }); ok(r.status === 409 && r.body.taken, 'a confirmed address cannot be taken by typing it');
reset({ 4001: acct(4001), 4002: acct(4002) }, { 4002: { email: 'owner@x.com' } });
r = await call('/account/email', { idToken: as(4001), email: 'owner@x.com' }); ok(r.status === 409, 'without proof, an address already in use is refused');
r = await call('/account/email', { idToken: as(4001), ...(await code('owner@x.com')) });
ok(r.status === 200 && db.account_proofs[4001].email === 'owner@x.com', 'with the emailed code, the real owner gets it');
r = await call('/account/email', { idToken: as(4001), email: 'other@x.com', otpChallenge: 'made.up', otpCode: '123456' }); ok(r.status === 403 && db.users_private[4001].email === 'owner@x.com', 'a wrong code changes nothing');
for (const b of [{ email: 'mine@x.com' }, { googleCredential: proof('mine@x.com') }]) {
  r = await call('/account/email', { idToken: as(4001, 60), ...b }); ok(r.status === 403 && r.body.stale && db.users_private[4001].email === 'owner@x.com', 'an hour-old session cannot change the address' + (b.email ? '' : ', even to a confirmed one'));
}
r = await call('/account/email', { idToken: as(4001, 60), email: 'owner@x.com' }); ok(r.status === 200 && db.account_proofs[4001].email === 'owner@x.com', 'saving the same address again is fine');
r = await call('/account/email', { idToken: as(4001), email: 'new@x.com' }); ok(r.status === 200 && !r.body.proved && !db.account_proofs[4001].email, 'a new, unconfirmed address loses the old confirmation');
ok(!db.users[4001].emailVerified, 'and the account no longer shows as confirmed');
ok((await call('/account/email', { email: 'new@x.com' })).status === 401, 'signed out: refused');

console.log('Google accounts');
reset({ 5001: acct(5001), 5002: acct(5002) });
r = await call('/account/google', { idToken: as(5001), googleCredential: proof('g@x.com', 'sub-a') }); ok(r.status === 200 && db.users[5001].googleSub === 'sub-a' && r.body.confirmed, 'connecting saves the id Google signed');
db.users[5002].googleSub = 'sub-a'; r = await call('/google-lookup', { credential: proof('g@x.com', 'sub-a') }); ok(r.status === 200 && r.body.number === 5001, 'a copied id does not stop the owner signing in');
r = await call('/mint-token', { number: 5001, googleCredential: proof('g@x.com', 'sub-a') }); ok(r.status === 200, 'and the owner gets in');
delete db.users[5002].googleSub; r = await call('/account/google', { idToken: as(5002), googleCredential: proof('g@x.com', 'sub-a') }); ok(r.status === 409 && r.body.taken === 5001, 'one Google account, one SCB account');
r = await call('/account/google', { idToken: as(5001), googleCredential: proof('h@x.com', 'sub-b') }); ok(r.status === 409 && r.body.other, 'a second Google account is refused until the first is removed');
r = await call('/account/google', { idToken: as(5001, 60), off: true }); ok(r.status === 403 && r.body.stale && db.users[5001].googleSub === 'sub-a', 'an hour-old session cannot disconnect it');
r = await call('/account/google', { idToken: as(5001), off: true }); ok(r.status === 200 && !db.users[5001].googleSub, 'a fresh one can');
r = await call('/account/google', { idToken: as(5002), googleCredential: proof('g@x.com', 'sub-a') }); ok(r.status === 200, 'after that it can be connected elsewhere');
ok(!r.body.confirmed && !(db.users_private[5002] || {}).email, 'but not with an address already confirmed by someone else');
ok((await call('/account/google', { idToken: as(5001), googleCredential: 'a.b.c' })).status === 401, 'a made-up Google answer is refused');

console.log('signing up');
const up = (n, x = {}) => call('/signup/bootstrap', { number: n, pwdHash: h('pw'), deviceId: 'dev_signup01', ...x }, '192.0.2.' + (n % 200));
reset({}); r = await up(9001, { email: 'n@x.com' }); ok(r.status === 200 && r.body.saved && !r.body.confirmed && db.users_private[9001].email === 'n@x.com', 'saves the email, unconfirmed');
r = await up(9002, { email: 'n@x.com', googleCredential: proof('n@x.com', 'sub-n') }); ok(r.status === 200 && r.body.confirmed && db.users[9002].googleSub === 'sub-n', 'the address\'s real owner can sign up although someone typed it in first');
r = await up(9003, { email: 'n@x.com', googleCredential: proof('n@x.com', 'sub-z') }); ok(r.status === 409, 'a confirmed address is taken');
r = await up(9004, { email: 'k@x.com', googleSub: 'sub-n', googleCredential: proof('k@x.com', 'sub-k') }); ok(r.status === 200 && db.users[9004].googleSub === 'sub-k', 'Google\'s own id is used, not the one the page sent');
r = await up(9005, { email: 'p@x.com', pwdHash: 'x'.repeat(5000) }); ok(r.status === 400, 'an oversized password hash is refused');
extra = { TURNSTILE_SECRET: 'k' };
for (const [a, want, m] of [[undefined, 403, 'no human check: refused'], ['bad', 403, 'a failed check: refused'], ['elsewhere', 403, 'a check solved on another site: refused'], ['good', 200, 'a passed check: accepted']]) { r = await up(9010 + want % 7 + (a ? a.length : 0), { email: 'h' + (a || '') + '@x.com', human: a }); ok(r.status === want, m); }
extra = {};

console.log('emailed codes');
reset({ 1: acct(1) }); let sent = 0; for (let i = 0; i < 120; i++) if ((await call('/send-otp', { email: 'p' + i + '@x.com' }, '198.51.' + i + '.9')).status === 200) sent++;
ok(sent === 30, 'strangers together get 30 a day (' + sent + ')');
ok((await call('/send-otp', { email: 'me@x.com', idToken: as(1) })).status === 200, 'someone signed in still gets a code');
sent = 1; for (let i = 0; i < 12; i++) if ((await call('/send-otp', { email: 'q' + i + '@x.com', idToken: as(1) }, '198.51.200.' + i)).status === 200) sent++;
ok(sent === 6, 'six an hour for one account (' + sent + ')');
ok((await call('/send-otp', { email: 'me@x.com', idToken: 'x.y.z' })).status === 401, 'a made-up sign-in is refused');

console.log('publishing rules'); const src = readFileSync(join(here, '..', 'worker.js'), 'utf8');
ok(Number(src.match(/RULES_MAX = (\d+)/)[1]) >= 2 * readFileSync(join(here, '..', '..', 'DATABASE_RULES_LIVE_2027-01-01.json')).length, 'the live rules fit, with room to grow');

console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
