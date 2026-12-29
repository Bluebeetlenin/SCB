// Tests POST /signup/bootstrap: creates users/<n> + users_private/<n>/pwd with the
// Worker's own admin access, atomically (ETag compare-and-swap) — so a client never
// needs the old anonymous-write rule exception that let anyone squat a free number.
// Run: node worker/test/signup-bootstrap.test.mjs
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

let db, etags;
const reset = (users = {}, lockdown = {}) => { db = { users, users_private: {}, lockdown, rate_limits: {} }; etags = new Map(); };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200, headers = {}) => new Response(JSON.stringify(b), { status, headers });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1]; const m = init.method || 'GET'; const path = parts.join('/');
    const h = init.headers || {};
    if (m === 'GET') return json(parent[last] ?? null, 200, { ETag: 'e' + (etags.get(path) || 0) });
    if (m === 'PUT') {
      const ifMatch = h['if-match'];
      if (ifMatch && ifMatch !== 'e' + (etags.get(path) || 0)) return json({ error: 'etag' }, 412);
      parent[last] = JSON.parse(init.body); etags.set(path, (etags.get(path) || 0) + 1); return json(parent[last]);
    }
    if (m === 'DELETE') { delete parent[last]; etags.set(path, (etags.get(path) || 0) + 1); return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
const ENV = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
async function call(body) {
  const res = await worker.fetch(new Request('https://w.test/signup/bootstrap', { method: 'POST', headers: { Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify(body) }), ENV);
  let b = null; try { b = await res.json(); } catch (e) {} return { status: res.status, body: b };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r;

reset();
r = await call({ number: 9500, pwdHash: 'hash1' });
ok(r.status === 200 && r.body.ok === true && typeof r.body.createdAt === 'number', 'creates a brand-new number');
ok(db.users[9500] && db.users[9500].number === 9500 && db.users[9500].createdAt === r.body.createdAt, 'users/<n> holds the number and createdAt');
ok(db.users_private[9500].pwd === 'hash1', 'users_private/<n>/pwd holds the hash, not the public record');

r = await call({ number: 9500, pwdHash: 'hash2' });
ok(r.status === 409, 'a second bootstrap for the same number is refused');
ok(db.users_private[9500].pwd === 'hash1', 'the original hash is untouched by the refused attempt');

reset();
r = await call({ number: 9501, pwdHash: 'hash1' });
ok(r.status === 200, 'first call for a fresh number succeeds');
r = await call({ number: 9501, pwdHash: 'attacker-hash' });
ok(r.status === 409 && db.users_private[9501].pwd === 'hash1', 'a racing second call loses cleanly, first caller keeps the number');

reset({ 9502: { number: 9502, createdAt: 1 } });
r = await call({ number: 9502, pwdHash: 'hash1' });
ok(r.status === 409, 'a number that already exists is refused outright, no write attempted');

reset();
r = await call({ number: 9503 });
ok(r.status === 400, 'missing pwdHash is refused');
r = await call({ pwdHash: 'hash1' });
ok(r.status === 400, 'missing number is refused');

reset({}, { active: true });
r = await call({ number: 9504, pwdHash: 'hash1' });
ok(r.status === 503 && r.body.lockdown === true, 'refused while lockdown is active');
ok(!db.users[9504], 'nothing was created during lockdown');

reset(); db.admin_site = { reserved_numbers: [9600] };
r = await call({ number: 9600, pwdHash: 'h' });
ok(r.status === 409 && !db.users[9600], 'a reserved number is refused');
for (const n of [2015, 999, '12ab', 123456]) { r = await call({ number: n, pwdHash: 'h' }); ok(r.status === 409, 'refuses number ' + n); }
reset(); for (let i = 0; i < 11; i++) r = await call({ number: 9700 + i, pwdHash: 'h' });
ok(r.status === 429 && !db.users[9710], 'the 11th sign-up from one address in an hour is refused');
reset({ 1200: { number: 1200, googleSub: 'g1' } }); db.users_private[1200] = { email: 'a@b.com' };
r = await call({ number: 9800, pwdHash: 'h', email: 'A@b.com' });
ok(r.status === 409 && r.body.reason === 'email' && !db.users[9800], 'an email that has an account is refused');
r = await call({ number: 9801, pwdHash: 'h', email: 'new@b.com', googleSub: 'g1' });
ok(r.status === 409 && r.body.reason === 'google' && !db.users[9801], 'a Google account already linked is refused');
r = await call({ number: 9802, pwdHash: 'h', email: 'new@b.com', googleSub: 'g2' });
ok(r.status === 200, 'a new email and Google account sign up');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
