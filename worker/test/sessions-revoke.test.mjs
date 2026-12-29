// Sign out everywhere: old sessions stop renewing and the Worker stops taking them.
// Run: node worker/test/sessions-revoke.test.mjs
import { generateKeyPairSync, createSign } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import './lib/etag.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'scb-worker-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(join(here, '..', 'worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 't@t.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const fb = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...fb.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64u = b => Buffer.from(b).toString('base64url');
function token(number, authTime = Math.floor(Date.now() / 1000) - 30) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })) + '.' + b64u(JSON.stringify({ iss: 'https://securetoken.google.com/p', aud: 'p', auth_time: authTime, iat: now - 5, exp: now + 3000, sub: 'u' + number, firebase: { sign_in_provider: 'custom' }, number: String(number) }));
  return body + '.' + createSign('RSA-SHA256').update(body).sign(fb.privateKey).toString('base64url');
}
const db = { users: { 1111: { number: 1111 } } }, revoked = [];
let refuse = false;
const at = parts => parts.reduce((n, p) => (n == null ? null : n[p]), db);
function put(parts, val) { let n = db; for (let i = 0; i < parts.length - 1; i++) n = (n[parts[i]] ??= {}); const k = parts.at(-1); if (val === null) delete n[k]; else n[k] = val; }
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [jwk] });
  if (u.hostname === 'identitytoolkit.googleapis.com') { if (refuse) return json({}, 403); revoked.push(JSON.parse(init.body)); return json({}); }
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean); const m = init.method || 'GET';
    if (m === 'GET') return json(at(parts) ?? null);
    if (m === 'PUT') { put(parts, JSON.parse(init.body)); return json({}); }
  }
  throw new Error('unexpected fetch ' + url);
};
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
const call = async (path, body) => { const res = await worker.fetch(new Request('https://w.test' + path, { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.7' }, body: JSON.stringify(body) }), env); return { status: res.status, body: await res.json() }; };
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r = await call('/sessions/revoke', { idToken: 'nonsense' }); ok(r.status === 401 && !revoked.length, 'no sign-in, nothing revoked');
refuse = true; r = await call('/sessions/revoke', { idToken: token(1111) });
ok(r.status === 502 && !db.sessions_after, 'if Firebase refuses, it says so and records nothing'); refuse = false;
const old = token(1111, Math.floor(Date.now() / 1000) - 600);
r = await call('/sessions/revoke', { idToken: token(1111), number: 2222 });
ok(r.status === 200 && revoked[0].localId === 'u1111' && db.sessions_after[1111] > 0, 'only the caller\'s own sessions end');
r = await call('/sessions/revoke', { idToken: old }); ok(r.status === 401, 'an older session is refused afterwards');
r = await call('/parent/pending', { idToken: old }); ok(r.status === 401, 'on other account routes too');
r = await call('/parent/pending', { idToken: token(1111, Math.floor(Date.now() / 1000) + 1) }); ok(r.status === 200, 'a new sign-in works');
if (failed) { console.log(failed + ' FAILED'); process.exit(1); }
console.log('all passed');
