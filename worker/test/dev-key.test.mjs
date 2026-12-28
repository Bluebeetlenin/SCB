// Developer keys: who may make one, shown once, only a hash kept, ten wrong tries, owner reset.
// Run: node worker/test/dev-key.test.mjs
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
function token(number, age = 5) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://securetoken.google.com/p', aud: 'p', iat: now - 5, auth_time: now - age, exp: now + 3000, sub: 'u' + number, firebase: { sign_in_provider: 'custom' }, number: String(number) };
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  return h + '.' + p + '.' + createSign('RSA-SHA256').update(h + '.' + p).sign(fb.privateKey).toString('base64url');
}
let db = { 'users/1111/adminAccess': { permissions: ['users_ban', 'dev_key'] }, 'users/2222/adminAccess': { permissions: ['users_ban'] } };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = b => new Response(JSON.stringify(b));
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com' && u.pathname.includes('securetoken')) return json({ keys: [jwk] });
  const key = u.pathname.replace(/\.json$/, '').slice(1);
  if (init.method === 'PUT') { const v = JSON.parse(init.body); if (v === null) delete db[key]; else db[key] = v['.sv'] ? (db[key] || 0) + v['.sv'].increment : v; return json(db[key] ?? null); }
  return json(db[key] ?? null);
};
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
const call = async (who, body) => {
  const r = await worker.fetch(new Request('https://w/admin/devkey', { method: 'POST', body: JSON.stringify({ idToken: token(who), ...body }) }), env);
  return { status: r.status, data: await r.json() };
};
ok((await call(2222, { action: 'create' })).status === 403, 'an admin without the permission cannot make a key');
const mine = (await call(1111, { action: 'create' })).data.code, boss = (await call(2015, { action: 'create' })).data.code;
ok(/^\d{10}$/.test(mine) && /^\d{10}$/.test(boss) && mine !== boss, 'a key is 10 digits');
ok(!JSON.stringify(db).includes(mine), 'the code itself is not stored');
const st = (await call(1111, { action: 'status' })).data;
ok(st.has === true && !('code' in st) && !('hash' in st), 'status says there is one and shows nothing of it');
ok((await call(1111, { action: 'verify', code: mine })).data.ok === true, 'the right code passes');
const wrong = mine === '0000000000' ? '1111111111' : '0000000000';
ok((await call(1111, { action: 'verify', code: wrong })).status === 403, 'a wrong one does not');
ok((await call(1111, { action: 'create' })).status === 403, 'a key is not replaced without the old one');
for (let i = 0; i < 12; i++) await call(1111, { action: 'verify', code: wrong });
ok((await call(1111, { action: 'verify', code: mine })).status === 429, 'after ten wrong tries even the right code waits');
ok((await call(1111, { action: 'reset', number: 2015, code: mine })).data.ok !== true && db['dev_keys/2015'], 'only the owner resets keys');
ok((await call(2015, { action: 'reset', number: 1111, code: boss })).data.ok === true && !db['dev_keys/1111'], 'the owner removes another admin\'s key');
for (let i = 0; i < 12; i++) await call(2015, { action: 'verify', code: boss });
ok((await call(2015, { action: 'verify', code: boss })).data.ok === true, 'right codes do not use up the tries');
ok((await call(2015, { action: 'verify', code: boss })).data.ok && db['dev_unlock/2015'].until > Date.now() && db['dev_unlock/2015'].at > 0, 'a right code opens a window tied to this sign-in');
ok((await call(2015, { action: 'lock' })).data.ok && !db['dev_unlock/2015'], 'and locking shuts it');
const old = await worker.fetch(new Request('https://w/admin/devkey', { method: 'POST', body: JSON.stringify({ idToken: token(2015, 3600), action: 'create', code: boss }) }), env);
ok(old.status === 403, 'a key is only made or replaced soon after signing in');
console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
