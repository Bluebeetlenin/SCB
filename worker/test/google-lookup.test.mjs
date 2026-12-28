// Tests POST /google-lookup: a verified Google sign-in -> account number. Nothing without a real signature.
// Run: node worker/test/google-lookup.test.mjs
import './lib/etag.mjs';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, '..', 'worker.js'), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'scb-worker-'));
writeFileSync(join(dir, 'worker.mjs'), source);
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;
const aud = source.match(/GOOGLE_CLIENT_ID\s*=\s*'([^']+)'/)[1];
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 't@t.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const db = { users: { 1111: { number: 1111, googleSub: 'sub-ann', email: 'ann@example.com' }, 2222: { number: 2222 } } };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [{ ...google.publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean); const m = init.method || 'GET';
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1];
    if (m === 'GET') return json(parent[last] ?? null);
    if (m === 'PUT') { const val = JSON.parse(init.body); if (val === null) delete parent[last]; else parent[last] = val; return json(val); }
  }
  throw new Error('unexpected fetch ' + url);
};
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function credential(sub, key = google.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64({ iss: 'https://accounts.google.com', aud, sub, iat: now, exp: now + 600 });
  return body + '.' + createSign('RSA-SHA256').update(body).sign(key).toString('base64url');
}
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
async function call(body, ip = '203.0.113.9') {
  const res = await worker.fetch(new Request('https://w.test/google-lookup', { method: 'POST', headers: { 'CF-Connecting-IP': ip, Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify(body) }), env, { waitUntil() {} });
  let b = null; try { b = await res.json(); } catch (e) {} return { status: res.status, body: b };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r = await call({ credential: credential('sub-ann') });
ok(r.status === 200 && r.body.number === 1111, 'finds the account linked to that Google identity');
ok(!JSON.stringify(r.body).includes('example'), 'the answer carries only the number');
r = await call({ credential: credential('sub-nobody') }); ok(r.status === 200 && r.body.number === null, 'an unlinked Google identity: number null');
r = await call({ credential: credential('sub-ann', privateKey) }); ok(r.status === 401 && !('number' in r.body), 'a credential Google did not sign gets nothing');
r = await call({}); ok(r.status === 401, 'no credential gets nothing');
let last; for (let i = 0; i < 31; i++) last = await call({ credential: credential('sub-ann') }, '198.51.100.7');
ok(last.status === 429, 'the 31st lookup from one address in an hour is refused');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
