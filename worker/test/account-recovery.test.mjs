// Tests account recovery for someone who lost their authenticator and backup codes.
// Run: node worker/test/account-recovery.test.mjs
import './lib/etag.mjs';
import { createHash, createHmac, generateKeyPairSync, createSign } from 'node:crypto';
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
  if (u.hostname === 'identitytoolkit.googleapis.com') { revoked++; return json({}); }
  if (u.hostname.endsWith('firebasedatabase.app')) {
    if (u.pathname === '/.json' && init.method === 'PATCH') {
      for (const [k, v] of Object.entries(JSON.parse(init.body))) { const p = k.split('/'), last = p.pop(); let o = db; for (const s of p) o = o[s] || (o[s] = {}); if (v === null) delete o[last]; else o[last] = v; }
      return json({});
    }
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1]; const m = init.method || 'GET';
    if (m === 'GET') return json(parent[last] ?? null);
    if (m === 'PUT') { if (onPut) onPut(parts.join('/')); const v = JSON.parse(init.body); if (stale && stale.test(parts.join('/'))) return json(null, 412); if (v === null) delete parent[last]; else parent[last] = v; return json(v); }
    if (m === 'PATCH') { const patch = JSON.parse(init.body), node = parent[last] || (parent[last] = {}); for (const [k, v] of Object.entries(patch)) { if (v === null) delete node[k]; else node[k] = v; } return json(node); }
    if (m === 'DELETE') { delete parent[last]; return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
let revoked = 0, onPut = null, stale = null, skew = 0; const realNow = Date.now.bind(Date); Date.now = () => realNow() + skew;
const DAY = 86400000, later = days => { skew += days * DAY; };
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


const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
function totp(secret) {
  let bits = ''; for (const c of secret) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(x => parseInt(x, 2))), m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const d = createHmac('sha1', key).update(m).digest(), o = d[19] & 15; return String((d.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const sha = s => createHash('sha256').update(s).digest('hex'), N = 5001, MARK = 'a'.repeat(64), NEW = 'v3$' + 'x'.repeat(40);
const none = o => !Object.values(o || {}).some(v => v && Object.keys(v).length);
let ipN = 0; const ip = () => '198.51.100.' + (ipN++ % 250);
const P = (path, b) => call(path, { number: N, ...b }, ip());
// An account with two-factor on, and optionally a long-confirmed email and a known device.
function make({ email = true, known = true, user = {}, emailDays = 90 } = {}) {
  db = { users: { [N]: acct(N, { totpEnabled: true, ...user }), 2015: acct(2015) }, users_private: { [N]: { totpSecret: SECRET, backupCodes: { old: true }, passkeys: [{ id: 'p' }] } }, rate_limits: {} };
  if (email) db.account_proofs = { [N]: { email: 'me@x.com', emailAt: Date.now() - emailDays * DAY } };
  if (known) db.device_marks = { [N]: { [sha(MARK)]: { at: 1 } } };
}
const lastCode = () => JSON.stringify(mailed.template_params).match(/(?<!\d)(\d{6})(?!\d)/)[1];
async function startCode(x = {}) { const c = (await P('/recovery/start', { password: 'right', deviceMark: MARK, send: true, ...x })).body.challenge; return { otpChallenge: c, otpCode: lastCode() }; }
async function begin({ email = true, mark = MARK } = {}) { return P('/recovery/start', { password: 'right', deviceMark: mark, begin: true, ...(email ? await startCode({ deviceMark: mark }) : {}) }); }
async function setup(key) { const c = await P('/recovery/code', { key }); return P('/recovery/setup', { key, otpChallenge: c.body.challenge, otpCode: c.status === 200 ? lastCode() : '' }); }
const finish = (key, secret, x = {}) => P('/recovery/finish', { key, password: 'right', newPwdHash: NEW, totpCode: totp(secret), ...x });
const state = async key => (await P('/recovery/state', { key })).body.state;
const unlockOwner = () => { const at = ago(1); db.dev_unlock = { 2015: { until: Date.now() + 60000, at } }; return token({ number: '2015', email: '', auth_time: at }); };
const signedIn = min => as(N, min);

console.log('what each account needs');
for (const [why, o, mark, days, owner] of [['email and a known device', {}, MARK, 7, false], ['email, unknown device', { known: false }, MARK, 14, true], ['no email, known device', { email: false }, MARK, 14, true], ['a made-up device mark', {}, 'b'.repeat(64), 14, true]]) {
  make(o); r = await P('/recovery/start', { password: 'right', deviceMark: mark });
  ok(r.status === 200 && r.body.days === days && r.body.owner === owner && none(db.recovery), `${why}: ${days} days, owner ${owner ? 'has to agree' : 'not needed'}, and nothing started yet`);
}
make({ email: false, known: false }); r = await P('/recovery/start', { password: 'right', begin: true });
ok(r.status === 403 && r.body.reason === 'none' && none(db.recovery), 'no email and an unknown device: refused');
make({ known: false, emailDays: 5 }); r = await P('/recovery/start', { password: 'right' });
ok(r.body.reason === 'none' && r.body.emailFrom > Date.now(), 'an email confirmed 5 days ago does not count yet, and says from when');
make({ email: false, known: false }); db.users_private[N].email = 'claimed@x.com'; db.users[N].emailVerified = true;
ok((await P('/recovery/start', { password: 'right' })).body.reason === 'none', 'an email the account only claims does not count');
for (const [why, n, user] of [['the owner', 2015, {}], ['an admin', N, { adminAccess: { permissions: ['x'] } }]]) { make({ user }); db.users[2015].totpEnabled = true; r = await P('/recovery/start', { number: n, password: 'right', deviceMark: MARK }); ok(r.body.reason === 'admin', why + ' cannot use it'); }
make({ user: { totpEnabled: false } }); ok((await P('/recovery/start', { password: 'right', deviceMark: MARK })).body.reason === 'off', 'not for accounts without two-factor');

console.log('proving who asks');
make({ user: { secQuestions: [{ q: 'a', hash: h('pizza') }, { q: 'b', hash: h('london') }] } });
ok((await P('/recovery/start', { password: 'wrong', deviceMark: MARK })).status === 401, 'a wrong password is refused');
ok((await P('/recovery/start', { secAnswers: ['pizza', 'london'], deviceMark: MARK })).status === 401, 'security answers do not replace the password');
ok((await P('/recovery/start', { number: 4444, password: 'right' })).status === 401, 'an unknown number answers the same as a wrong password');
const tries = []; for (let i = 0; i < 45; i++) tries.push((await P('/recovery/start', { password: 'g' + i })).status);
ok(tries.includes(429) && tries.filter(s => s === 401).length <= 40, 'guessing here uses up the sign-in limit');
make(); r = await P('/recovery/start', { password: 'right', deviceMark: MARK, begin: true });
ok(r.status === 403 && r.body.reason === 'code' && none(db.recovery), 'nothing starts without the emailed code');
let c = await startCode(); const wrong = c.otpCode === '123456' ? '654321' : '123456';
ok((await P('/recovery/start', { password: 'right', deviceMark: MARK, begin: true, ...c, otpCode: wrong })).status === 403, 'or with a wrong one');
c = await code('me@x.com', ip()); ok((await P('/recovery/start', { password: 'right', deviceMark: MARK, begin: true, ...c })).status === 403, 'an ordinary email code cannot start a recovery');
make(); c = await startCode(); r = await call('/account/email', { idToken: signedIn(1), ...c }, ip()); ok(r.status === 403, 'a recovery code cannot confirm an email');
ok((await call('/verify-otp', { challenge: c.otpChallenge, code: c.otpCode }, ip())).status === 401, 'nor pass the ordinary code check');
r = await P('/recovery/start', { password: 'right', deviceMark: MARK, begin: true, ...c }); ok(r.status === 200 && r.body.key, 'the right code starts it');
ok((await P('/recovery/start', { password: 'right', deviceMark: MARK, begin: true, ...c })).status === 403, 'and works once');
ok(!JSON.stringify(db.recovery).includes(r.body.key), 'the key is stored only as a hash');
make(); const mails = []; for (let i = 0; i < 7; i++) mails.push((await P('/recovery/start', { password: 'right', deviceMark: MARK, send: true })).status);
ok(mails.filter(s => s === 200).length === 5 && mails[6] === 429, 'five emails a day at most');

console.log('the wait');
make(); let key = (await begin()).body.key;
ok((await P('/recovery/code', { key })).body.reason === 'wait' && (await P('/recovery/setup', { key })).body.reason === 'wait' && (await finish(key, SECRET)).body.reason === 'wait', 'no later step works before the time is up');
ok((await P('/recovery/state', { key: 'c'.repeat(64) })).status === 404, 'another key sees nothing');
later(6.9); ok(!(await state(key)).go, 'day 6: still waiting'); later(0.2); ok((await state(key)).go, 'day 7: ready');
const firstAt = db.recovery[N].at; const key2 = (await begin()).body.key;
ok(db.recovery[N].at > firstAt && !(await state(key2)).go && (await P('/recovery/state', { key })).status === 404, 'asking again replaces the request and starts the wait over');
later(7 + 31); ok((await P('/recovery/state', { key: key2 })).status === 404, 'an unused request ends');

console.log('finishing');
make(); key = (await begin()).body.key; later(7.1);
ok((await P('/recovery/setup', { key })).status === 403, 'the second emailed code is required');
c = await startCode(); ok((await P('/recovery/setup', { key, ...c })).status === 403, 'a code for the first step does not open the last one');
r = await setup(key); const secret = r.body.secret;
ok(r.status === 200 && /^[A-Z2-7]{32}$/.test(secret) && db.users_private[N].totpSecret === SECRET, 'a new authenticator key is given, and the old one still stands');
ok((await finish(key, secret, { totpCode: '000000' === totp(secret) ? '111111' : '000000' })).body.reason === 'totp', 'a wrong code from the new app is refused');
ok((await finish(key, secret, { password: 'wrong' })).status === 401, 'and so is a wrong password');
ok((await finish(key, secret, { newPwdHash: 'plain' })).status === 400, 'and a new password that is not hashed');
stale = /^recovery\/5001$/; r = await finish(key, secret); stale = null; ok(r.status === 409 && db.users_private[N].totpSecret === SECRET, 'if it was stopped at the same moment, nothing changes');
later(0.5); ok((await finish(key, secret)).body.reason === 'setup', 'the new key has to be used within the hour');
const s2 = (await setup(key)).body.secret; revoked = 0; db.push_subs = { [N]: { subs: {} } }; r = await finish(key, s2);
const pr = db.users_private[N], us = db.users[N];
ok(r.status === 200 && r.body.token && pr.pwd === NEW && pr.totpSecret === s2 && us.totpEnabled === true, 'new password and new authenticator are in place');
ok(revoked === 1 && db.sessions_after[N] && !db.push_subs[N], 'every other device is signed out');
ok(!pr.passkeys && !pr.trustedDevices && Object.keys(pr.backupCodes).length === 10 && !pr.backupCodes.old, 'old passkeys, remembered devices and backup codes are gone');
ok(pr.backupCodes[sha('scb-backup:' + N + ':' + r.body.backupCodes[0].replace('-', ''))], 'the new backup codes are the ones shown');
ok(!db.recovery[N] && Object.keys(db.device_marks[N]).length === 1 && !db.device_marks[N][sha(MARK)], 'the request is used up and only this device is known');
ok((await finish(key, s2)).status === 404, 'it cannot be used twice');
ok(!JSON.stringify(db.admin_site).match(/me@x|secret/i), 'the log names no email or key');

console.log('the owner has to agree');
make({ known: false }); key = (await begin()).body.key; later(14.1); ok(!(await state(key)).go, 'the wait alone is not enough');
ok((await call('/admin/recovery', { idToken: signedIn(5), list: true }, ip())).status === 403, 'only the owner sees requests');
r = await call('/admin/recovery', { idToken: unlockOwner(), list: true }, ip()); const item = r.body.list[0];
ok(item.number === N && !/keyHash|secret|me@x/.test(JSON.stringify(r.body)), 'the list has no email, key or hash');
const t = unlockOwner(); delete db.dev_unlock; ok((await call('/admin/recovery', { idToken: t, number: N, id: item.id, approve: true }, ip())).body.devKey === true, 'agreeing takes the developer key');
ok((await call('/admin/recovery', { idToken: unlockOwner(), number: N, id: 'other', approve: true }, ip())).status === 404, 'a yes counts for one request only');
r = await call('/admin/recovery', { idToken: unlockOwner(), number: N, id: item.id, approve: true }, ip()); ok(r.status === 200 && (await state(key)).go, 'with a yes it goes on');
make({ known: false }); key = (await begin()).body.key; r = await call('/admin/recovery', { idToken: unlockOwner(), number: N, id: db.recovery[N].id, approve: true }, ip());
ok(!(await state(key)).go, 'an early yes does not shorten the wait');
r = await call('/admin/recovery', { idToken: unlockOwner(), number: N, id: db.recovery[N].id }, ip()); ok(!db.recovery[N] && !db.users[N].banned && none(db.recovery_freeze), 'a no ends the request and leaves no mark on the account');

console.log('a device that is still signed in');
make(); key = (await begin()).body.key; 
const before = () => token({ number: String(N), email: '', auth_time: Math.floor(Date.now() / 1000) - 20 * 86400 });
r = await call('/recovery/mine', { idToken: before() }, ip()); ok(r.body.open && !/@|key|secret/i.test(JSON.stringify(r.body)) && r.body.codes === 1, 'it is told, without the address or any key');
later(7.1); ok(!(await state(key)).go && (await state(key)).needOwner, 'used and silent: only the owner can let it go on');
await call('/admin/recovery', { idToken: unlockOwner(), number: N, id: db.recovery[N].id, approve: true }, ip()); ok((await state(key)).go, 'so a stolen phone cannot block the real person for good');
make(); key = (await begin()).body.key; await call('/recovery/mine', { idToken: before() }, ip()); r = await call('/recovery/approve', { idToken: before() }, ip()); later(7.1);
ok(r.status === 200 && (await state(key)).go, 'approved from the device: no owner needed');
make(); key = (await begin()).body.key; r = await call('/recovery/approve', { idToken: token({ number: String(N), auth_time: Math.floor(Date.now() / 1000) + 2 }) }, ip()); ok(r.status === 403, 'a session from after the request cannot approve it');
make({ known: false }); key = (await begin()).body.key; await call('/recovery/approve', { idToken: before() }, ip()); later(14.1); ok(!(await state(key)).go, 'a device\'s yes does not replace the owner\'s');

console.log('"This wasn\'t me"');
make(); key = (await begin()).body.key; r = await call('/recovery/stop', { idToken: before() }, ip());
ok(r.body.frozen === false && (await P('/recovery/state', { key })).status === 404 && none(db.recovery_freeze), 'from any device it stops the request, and does no more');
make(); await begin(); r = await call('/recovery/stop', { idToken: signedIn(2) }, ip());
ok(r.body.frozen && db.users[N].mustChangePassword === true && (await P('/recovery/start', { password: 'right', deviceMark: MARK })).body.reason === 'frozen', 'after a fresh sign-in it also blocks requests and asks for a new password');
later(31); ok((await P('/recovery/start', { password: 'right', deviceMark: MARK })).status === 200, 'the block ends after 30 days');

console.log('a thief keeps stopping it');
const OWN = (b, t) => call('/admin/recovery', { idToken: t || unlockOwner(), ...b }, ip());
make(); db.device_marks[N][sha('thief')] = { at: 2 }; db.users_private[N].trustedDevices = [{ hash: 'x' }]; db.push_subs = { [N]: { subs: {} } };
for (let i = 0; i < 3; i++) { key = (await begin()).body.key; await call('/recovery/stop', { idToken: before() }, ip()); }
ok((await P('/recovery/start', { password: 'right', deviceMark: MARK, begin: true, ...(await startCode()) })).status === 429, 'after three stopped requests the week is used up');
r = await P('/recovery/state', { key }); ok(r.status === 404 && r.body.stopped === true && !r.body.signedOut, 'the one who asked is told it was stopped');
ok(!(await P('/recovery/state', { key: 'c'.repeat(64) })).body.stopped, 'nobody else is');
r = await OWN({ list: true }); let st = r.body.stopped[0]; ok(r.body.stopped.length === 1 && st.number === N && st.known && !/keyHash|mark|me@x/.test(JSON.stringify(r.body)), 'the owner sees it, without the key, the device or the address');
ok((await OWN({ number: N, id: st.id, signOut: true }, signedIn(5))).status === 403, 'nobody but the owner can sign the devices out');
const tk = unlockOwner(); delete db.dev_unlock; ok((await OWN({ number: N, id: st.id, signOut: true }, tk)).body.devKey === true, 'it takes the developer key');
ok((await OWN({ number: N, id: 'other', signOut: true })).status === 404 && none(db.sessions_after), 'and the request it is about');
revoked = 0; const thief = before(); r = await OWN({ number: N, id: st.id, signOut: true });
ok(r.status === 200 && revoked === 1 && db.sessions_after[N] && !db.push_subs[N] && !db.users_private[N].trustedDevices, 'every device is signed out');
ok(Object.keys(db.device_marks[N]).join() === sha(MARK), 'only the device that asked is still a known one');
ok(db.users_private[N].pwd === undefined && db.users[N].pwd === h('right') && db.users_private[N].totpSecret === SECRET && !db.recovery[N], 'the password and two-factor are untouched, and nobody is let in');
ok((await call('/recovery/stop', { idToken: thief }, ip())).status === 401, 'the stolen phone can no longer stop anything');
ok((await P('/recovery/state', { key })).body.signedOut === true && (await OWN({ list: true })).body.stopped.length === 0, 'the one who asked is told, and it leaves the list');
ok((await OWN({ number: N, id: st.id, signOut: true })).status === 404, 'it works once per stopped request');
later(1.1); r = await begin(); key = r.body.key; ok(r.status === 200 && r.body.state.needOwner, 'a new request can start, and now needs the owner too');
later(7.1); ok(!(await state(key)).go, 'the wait alone is not enough'); await OWN({ number: N, id: db.recovery[N].id, approve: true }); ok((await state(key)).go, 'with a yes it goes on');
r = await setup(key); ok((await finish(key, r.body.secret)).status === 200 && !(db.recovery_stopped || {})[N], 'and it finishes');
make(); await begin(); await call('/recovery/stop', { idToken: signedIn(2) }, ip()); ok((await OWN({ list: true })).body.stopped.length === 0, 'a stop after a fresh sign-in with a code cannot be undone by the owner');
make(); await begin(); await call('/recovery/stop', { idToken: before() }, ip()); r = await call('/mint-token', { number: N, password: 'right', check2fa: true, totpCode: totp(SECRET) }, ip()); ok(r.status === 200 && (await OWN({ list: true })).body.stopped.length === 0, 'a sign-in with a real code takes it off the list');
make(); await begin(); await call('/recovery/stop', { idToken: before() }, ip()); st = db.recovery_stopped[N]; db.users[N].adminAccess = { permissions: [] }; ok((await OWN({ number: N, id: st.id, signOut: true })).status === 403, 'not for an admin account');
delete db.users[N].adminAccess; later(31); ok((await OWN({ list: true })).body.stopped.length === 0 && (await OWN({ number: N, id: st.id, signOut: true })).status === 404, 'after 30 days it is gone');
make(); await call('/recovery/stop', { idToken: before() }, ip()); ok(none(db.recovery_stopped), 'stopping when nothing is open leaves nothing');

console.log('signing in normally');
make(); key = (await begin()).body.key; r = await call('/mint-token', { number: N, password: 'right', check2fa: true }, ip()); ok(r.status === 403 && db.recovery[N], 'the password alone does not touch a request');
r = await call('/mint-token', { number: N, password: 'right', check2fa: true, totpCode: totp(SECRET) }, ip());
ok(r.status === 200 && !db.recovery[N], 'a sign-in with a real code ends it');
ok(/^[0-9a-f]{64}$/.test(r.body.deviceMark) && db.device_marks[N][sha(r.body.deviceMark)], 'and makes the device a known one');
make({ user: { totpEnabled: false }, known: false }); r = await call('/mint-token', { number: N, password: 'right', check2fa: true }, ip()); ok(r.status === 200 && !r.body.deviceMark && none(db.device_marks), 'without a code there is no mark');

console.log('changes along the way');
make(); key = (await begin()).body.key; later(7.1); db.account_proofs[N] = { email: 'thief@x.com', emailAt: Date.now() }; r = await P('/recovery/code', { key }); ok(r.body.reason === 'email' && !db.recovery[N], 'a changed email ends the request');
make(); key = (await begin()).body.key; later(7.1); db.users[N].adminAccess = { permissions: [] }; ok((await P('/recovery/code', { key })).status === 403 && !db.recovery[N], 'so does becoming an admin');
make(); key = (await begin()).body.key; later(7.1); db.users[N].banned = true; ok((await P('/recovery/setup', { key })).status === 403, 'a suspended account cannot finish');
make(); failOn = /device_marks|account_proofs/; r = await P('/recovery/start', { password: 'right', deviceMark: MARK }); failOn = null; ok(r.status === 502, 'a database that does not answer is "try again", not a refusal');
make({ email: false }); key = (await begin({ email: false })).body.key; later(14.1); await call('/admin/recovery', { idToken: unlockOwner(), number: N, id: db.recovery[N].id, approve: true }, ip());
r = await P('/recovery/setup', { key }); ok(r.status === 200 && (await finish(key, r.body.secret)).status === 200, 'the route without an email finishes too');

console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
