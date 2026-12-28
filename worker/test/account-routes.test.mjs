// Tests POST /admin/account-email (owner only, audit-logged) and POST /family/child-private (only the parent who made the child,
// valid dates only, never overwrites).
// Run: node worker/test/account-routes.test.mjs
import './lib/etag.mjs';
import { generateKeyPairSync, createSign } from 'node:crypto';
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
  const claims = { iss: 'https://securetoken.google.com/p', aud: 'p', iat: now - 5, exp: now + 3000, sub: 'u' + number, firebase: { sign_in_provider: 'custom' }, number: String(number) };
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  return h + '.' + p + '.' + createSign('RSA-SHA256').update(h + '.' + p).sign(fb.privateKey).toString('base64url');
}
let db; const reset = () => { db = {
  users: { 1111: { number: 1111, email: 'public@x.com' }, 2222: { number: 2222 }, 5001: { number: 5001, childOf: 1111, accountTier: 'child' }, 5002: { number: 5002, childOf: 3333 }, 5003: { number: 5003, childOf: 1111, deleted: true } },
  users_private: { 2222: { email: 'private@x.com' } }, admin_site: {}, rate_limits: {} }; };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com' && u.pathname.includes('securetoken')) return json({ keys: [jwk] });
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
let ipn = 1;
async function call(route, body, who = 2015) {
  const res = await worker.fetch(new Request('https://w.test/' + route, { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.' + (ipn++), Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify({ ...body, idToken: who ? token(who) : 'x' }) }), env);
  let text = await res.text(); let b = null; try { b = JSON.parse(text); } catch (e) {} return { status: res.status, body: b, text };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r;
reset();
r = await call('admin/account-email', { number: 2222 }, 1111); ok(r.status === 403, 'admin email: a normal account is refused');
r = await call('admin/account-email', { number: 2222 }, null); ok(r.status === 401, 'admin email: no session is refused');
r = await call('admin/account-email', { number: 'x' }); ok(r.status === 400, 'admin email: a bad number is refused');
r = await call('admin/account-email', { number: 2222 }); ok(r.status === 200 && r.body.email === 'private@x.com', 'admin email: owner reads the private email');
r = await call('admin/account-email', { number: 1111 }); ok(r.body.email === 'public@x.com', 'admin email: falls back to the public email until the migration');
r = await call('admin/account-email', { number: 9999 }); ok(r.status === 200 && r.body.email === '', 'admin email: unknown account gives an empty email');
const log = Object.values(db.admin_site.audit_log || {});
ok(log.length === 3 && log.every(e => e.by === 2015 && e.action === 'viewed account email'), 'admin email: each lookup is in the audit log');
ok(!JSON.stringify(log).includes('@x.com'), 'admin email: the audit log never holds the email');
r = await call('family/child-private', { childNumber: 5001, birthdate: '2015-06-09' }, 1111);
ok(r.status === 200 && db.users_private[5001].birthdate === '2015-06-09' && db.users[5001].bday === '06-09', 'child: the parent stores the birth date privately and the month-day publicly');
ok(db.users[5001].birthdate === undefined, 'child: nothing full goes in the public record');
r = await call('family/child-private', { childNumber: 5001, birthdate: '2010-01-01' }, 1111); ok(r.status === 409 && db.users_private[5001].birthdate === '2015-06-09', 'child: an existing date is never overwritten');
r = await call('family/child-private', { childNumber: 5002, birthdate: '2015-06-09' }, 1111); ok(r.status === 403 && !db.users_private[5002], "child: another person's child is refused");
r = await call('family/child-private', { childNumber: 2222, birthdate: '2015-06-09' }, 1111); ok(r.status === 403, 'child: an ordinary account is refused');
r = await call('family/child-private', { childNumber: 5003, birthdate: '2015-06-09' }, 1111); ok(r.status === 403, 'child: a deleted profile is refused');
for (const bad of ['2015-13-01', '2015-06-40', 'nonsense', '', '2999-01-01', '1800-01-01']) { reset(); r = await call('family/child-private', { childNumber: 5001, birthdate: bad }, 1111); if (r.status !== 400) { ok(false, 'child: bad date ' + bad + ' is refused'); } }
ok(true, 'child: bad dates are refused');
r = await call('family/child-private', { childNumber: 5001, birthdate: '2015-06-09' }, null); ok(r.status === 401, 'child: no session is refused');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
