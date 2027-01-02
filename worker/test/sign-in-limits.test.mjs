// Sign-in limits and account checks: every guess is counted even when sent all at once,
// only real account numbers are accepted, and owner actions need the developer key.
// Run: node worker/test/sign-in-limits.test.mjs
import { generateKeyPairSync, createSign, createHash } from 'node:crypto';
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
const fb = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...fb.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64u = b => Buffer.from(b).toString('base64url');
function token(number) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })) + '.' + b64u(JSON.stringify({ iss: 'https://securetoken.google.com/p', aud: 'p', iat: now - 5, exp: now + 3000, sub: 'u' + number, firebase: { sign_in_provider: 'custom' }, number: String(number) }));
  return body + '.' + createSign('RSA-SHA256').update(body).sign(fb.privateKey).toString('base64url');
}
const RIGHT = 'c'.repeat(64);  // what the app sends: the password after its own hashing
const stored = 'v3$600000$c2FsdA==$' + createHash('sha256').update(RIGHT).digest('hex');

let db; const reset = (extra = {}) => { db = { users: { 1111: { number: 1111, pwd: stored }, 2015: { number: 2015 } }, users_private: {}, ...extra }; };
const at = parts => parts.reduce((n, p) => (n == null ? null : n[p]), db);
const tag = v => createHash('sha1').update(JSON.stringify(v ?? null)).digest('hex');
function put(parts, val) { let n = db; for (let i = 0; i < parts.length - 1; i++) n = (n[parts[i]] ??= {}); const last = parts.at(-1); if (val === null) delete n[last]; else n[last] = val; }
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200, headers) => new Response(JSON.stringify(b), { status, headers });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [jwk] });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean); const m = init.method || 'GET';
    await new Promise(r => setImmediate(r));
    if (m === 'GET' && u.searchParams.get('shallow') === 'true') return json(Object.fromEntries(Object.keys(db).map(k => [k, true])));
    if (m === 'GET') return json(at(parts) ?? null, 200, { ETag: tag(at(parts)) });
    const match = init.headers && init.headers['if-match'];
    if (match && match !== tag(at(parts))) return json({ error: 'changed' }, 412);
    if (m === 'PUT') { put(parts, JSON.parse(init.body)); return json(at(parts)); }
    if (m === 'DELETE') { put(parts, null); return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
async function call(path, body, ip = '203.0.113.7') {
  const res = await worker.fetch(new Request('https://w.test' + path, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), env);
  return { status: res.status, body: await res.json() };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r;

console.log('account numbers');
reset();
for (const n of ['users', '02015', '01111', 'x y<img>', ['1111'], { a: 1 }, 0]) {
  r = await call('/mint-token', { number: n, password: 'x' }); ok(r.status === 400, 'sign-in refuses the number ' + JSON.stringify(n));
}
r = await call('/signup/bootstrap', { number: '02015', pwdHash: stored }); ok(r.status === 409 && !db.users['02015'], 'sign-up refuses a zero-padded copy of a number');

console.log('password guessing');
reset();
let got = await Promise.all(Array.from({ length: 60 }, (_, i) => call('/mint-token', { number: '1111', password: 'wrong' + i }, '198.51.100.' + i)));
let checked = got.filter(x => x.status === 401).length;
ok(checked <= 40 && got.some(x => x.status === 429), '60 guesses sent at once from 60 addresses: only ' + checked + ' were checked');
reset();
got = []; for (let i = 0; i < 9; i++) got.push((await call('/mint-token', { number: '1111', password: 'no' + i }, '198.51.100.7')).status);
ok(got.slice(0, 5).every(s => s === 401) && got.slice(5).every(s => s === 429), 'one address gets five tries, then waits: ' + got.join(','));
r = await call('/mint-token', { number: '1111', password: RIGHT }, '192.0.2.1'); ok(r.status === 200, 'the owner of the account can still sign in from elsewhere');
ok(typeof db.users[1111].lastLockoutAt === 'number', 'and is told that someone was guessing');
reset();
got = []; for (let i = 0; i < 8; i++) got.push((await call('/mint-token', { number: '1111', password: 'no' + i }, '2001:db8:1:2:' + i + '::1')).status);
ok(got.filter(s => s === 401).length === 5, 'addresses in one IPv6 /64 share one count: ' + got.join(','));
reset();
for (let i = 0; i < 30; i++) await call('/mint-token', { number: '1111', password: RIGHT }, '192.0.2.9');
r = await call('/mint-token', { number: '1111', password: RIGHT }, '192.0.2.9'); ok(r.status === 200, 'good sign-ins are handed back and never run out');

console.log('a device used before is not locked out by a stranger');
reset(); r = await call('/mint-token', { number: '1111', password: RIGHT }, '192.0.2.50'); const mark = r.body.signInMark;
ok(/^[0-9a-f]{64}$/.test(mark) && !JSON.stringify(db.signin_marks).includes(mark), 'a sign-in leaves a mark, and the server keeps only its hash');
for (let i = 0; i < 45; i++) await call('/mint-token', { number: '1111', password: 'bad' + i }, '198.51.100.' + i);
r = await call('/mint-token', { number: '1111', password: RIGHT }, '192.0.2.51'); ok(r.status === 429, 'after 45 guesses an unknown device has to wait');
r = await call('/mint-token', { number: '1111', password: RIGHT, signInMark: mark }, '192.0.2.50'); ok(r.status === 200 && r.body.signInMark === mark, 'the known one gets in and keeps its mark');
r = await call('/mint-token', { number: '1111', password: RIGHT, signInMark: 'f'.repeat(64) }, '192.0.2.52'); ok(r.status === 429, 'a made-up mark does not help');
got = []; for (let i = 0; i < 22; i++) got.push((await call('/mint-token', { number: '1111', password: 'no' + i, signInMark: mark }, '192.0.2.50')).status);
ok(got.filter(s => s === 401).length === 20 && got[21] === 429, 'a known device gets 20 wrong tries an hour, no more: ' + got.filter(s => s === 401).length);
db.users[2222] = { number: 2222, pwd: stored }; db.rate_limits.mint_try_acct = {}; got = [];
for (let i = 0; i < 7; i++) got.push((await call('/mint-token', { number: '2222', password: 'no' + i, signInMark: mark }, '192.0.2.53')).status);
ok(got.filter(s => s === 401).length === 5, 'and its mark is worth nothing on another account: ' + got.join(','));

console.log('a planted record');
reset({ users: { users: { 1111: { number: 1111 } }, 1111: { number: 1111, pwd: stored } } });
r = await call('/mint-token', { number: '1111', password: RIGHT }); ok(r.status === 200, 'the real account is unaffected');

console.log('owner actions need the developer key');
const owner = token(2015);
reset();
r = await call('/lockdown/start', { idToken: owner }); ok(r.status === 403 && !db.lockdown, 'no key: the site cannot be locked down');
r = await call('/lockdown/export', { idToken: owner }); ok(r.status === 403, 'no key: nothing can be exported');
r = await call('/lockdown/export', { idToken: owner, node: 'users_private', ticket: (Date.now() + 100000) + '.forged' }); ok(r.status === 403, 'a made-up pass is refused');
db.dev_unlock = { 2015: { until: Date.now() + 60000, at: 0 } };
r = await call('/lockdown/export', { idToken: owner }); const pass = r.body.ticket; ok(r.status === 200 && pass, 'with the key window the list comes with a pass');
delete db.dev_unlock;
r = await call('/lockdown/export', { idToken: owner, node: 'users', ticket: pass }); ok(r.status === 200, 'the pass reads the rest after the window closes');
r = await call('/lockdown/export', { idToken: owner, ticket: pass }); ok(r.status === 403, 'but cannot start a new export');

console.log('errors');
r = await worker.fetch(new Request('https://w.test/mint-token', { method: 'POST', headers: { 'CF-Connecting-IP': '192.0.2.200' }, body: JSON.stringify({ number: '1111', password: 'x' }) }), { FIREBASE_PROJECT_ID: 'p', SERVICE_ACCOUNT_JSON: 'not json' });
const t = await r.text(); ok(r.status === 500 && !/SERVICE_ACCOUNT|JSON\.parse|Unexpected/.test(t), 'no internal detail reaches the caller');
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
