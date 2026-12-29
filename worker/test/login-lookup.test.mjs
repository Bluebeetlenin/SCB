// Tests POST /login-lookup: email -> account number, same answer shape when unknown, limited per IP,
// and it still works after the email has moved from `users` to `users_private`.
// Run: node worker/test/login-lookup.test.mjs
import './lib/etag.mjs';
import { generateKeyPairSync } from 'node:crypto';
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
let db; const reset = (extra = {}) => { db = { users: { 1111: { number: 1111, email: 'Ann@Example.com' }, 2222: { number: 2222 }, 3333: { number: 3333 } }, users_private: { 2222: { email: 'bob@example.com' } }, rate_limits: {}, ...extra }; };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean); const m = init.method || 'GET';
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1];
    if (m === 'GET') return json(parent[last] ?? null);
    if (m === 'PUT') { const val = JSON.parse(init.body); if (val === null) delete parent[last]; else parent[last] = val; return json(val); }
  }
  throw new Error('unexpected fetch ' + url);
};
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
async function call(body, ip = '203.0.113.9') {
  const res = await worker.fetch(new Request('https://w.test/login-lookup', { method: 'POST', headers: { 'CF-Connecting-IP': ip, Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify(body) }), env);
  let b = null; try { b = await res.json(); } catch (e) {} return { status: res.status, body: b };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r;
reset();
r = await call({ email: 'ann@example.com' }); ok(r.status === 200 && r.body.number === 1111, 'finds an account by email, ignoring letter case');
r = await call({ email: '  ANN@example.com ' }); ok(r.body.number === 1111, 'ignores spaces around the email');
r = await call({ email: 'bob@example.com' }); ok(r.body.number === 2222, 'still finds it after the email moved to users_private');
r = await call({ email: 'nobody@example.com' }); ok(r.status === 200 && r.body.ok === true && r.body.number === null, 'unknown email: same shape, number null');
r = await call({ email: 'not-an-email' }); ok(r.status === 200 && r.body.number === null, 'a malformed email is answered the same way');
r = await call({}); ok(r.status === 200 && r.body.number === null, 'a missing email is answered the same way');
r = await call({ email: 'ann@example.com' }); ok(!JSON.stringify(r.body).includes('Example'), 'the answer carries only the number');
reset(); let last; for (let i = 0; i < 31; i++) last = await call({ email: 'ann@example.com' }, '198.51.100.7');
ok(last.status === 429, 'the 31st lookup from one address in an hour is refused');
r = await call({ email: 'ann@example.com' }, '198.51.100.8'); ok(r.status === 200, 'another address is not affected');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
