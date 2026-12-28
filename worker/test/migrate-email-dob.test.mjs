// Tests POST /migrate/email-dob: owner only, dry run counts only, copy never overwrites, strip refuses until safe,
// restore undoes it, and no answer ever contains an email or a date.
// Run: node worker/test/migrate-email-dob.test.mjs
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
  dev_unlock: { 2015: { until: Date.now() + 600000, at: 0 } },
  users: {
    1111: { number: 1111, email: 'a@x.com', birthdate: '1990-03-07' },
    2222: { number: 2222, email: 'b@x.com', birthdate: '2012-12-31' },
    3333: { number: 3333, name: 'no private data' },
    4444: { number: 4444, email: 'd@x.com' },
  },
  users_private: { 2222: { email: 'b@x.com' }, 4444: { email: 'DIFFERENT@x.com' } }, rate_limits: {} }; };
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
async function call(mode, who = 2015) {
  const res = await worker.fetch(new Request('https://w.test/migrate/email-dob', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.' + (ipn++), Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify({ idToken: who ? token(who) : 'x', mode }) }), env);
  let text = await res.text(); let b = null; try { b = JSON.parse(text); } catch (e) {} return { status: res.status, body: b, text };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const leaks = t => /@x\.com|1990-|2012-/i.test(t);
let r;
reset();
r = await call('dry', 1111); ok(r.status === 403, 'a normal account is refused');
r = await call('dry', null); ok(r.status === 401, 'no valid session is refused');
r = await call('nonsense'); ok(r.status === 400, 'an unknown mode is refused');
r = await call('dry');
ok(r.status === 200 && r.body.withEmail === 3 && r.body.withBirthdate === 2, 'dry run counts accounts with email and birth date');
ok(r.body.missing === 2 && r.body.conflicts.length === 1 && r.body.conflicts[0] === 4444, 'dry run finds the missing accounts and the one conflict by number');
ok(!leaks(r.text), 'dry run answer holds no email or date');
ok(db.users[1111].email === 'a@x.com' && !db.users_private[1111], 'dry run changes no account');
r = await call('strip'); ok(r.status === 409 && db.users[1111].email === 'a@x.com', 'strip refuses while something is missing or in conflict');
r = await call('copy');
ok(r.body.ok === true && db.users_private[1111].email === 'a@x.com' && db.users_private[1111].birthdate === '1990-03-07', 'copy fills the missing private values');
ok(db.users_private[2222].birthdate === '2012-12-31' && db.users_private[2222].email === 'b@x.com', 'copy fills only what was missing on a partly copied account');
ok(db.users_private[4444].email === 'DIFFERENT@x.com', 'copy never overwrites a different private value');
ok(db.users[1111].bday === '03-07' && db.users[2222].bday === '12-31', 'copy adds the month-and-day field');
ok(!leaks(r.text), 'copy answer holds no email or date');
r = await call('strip'); ok(r.status === 409 && db.users[1111].email === 'a@x.com', 'strip still refuses while the conflict is open');
db.users_private[4444].email = 'd@x.com'; // the owner settles the conflict
r = await call('dry'); ok(r.body.missing === 0 && r.body.conflicts.length === 0, 'dry run is clean after copy');
r = await call('strip');
ok(r.status === 200 && r.body.ok === true, 'strip runs when everything is copied');
ok(db.users[1111].email === undefined && db.users[1111].birthdate === undefined && db.users[2222].email === undefined && db.users[4444].email === undefined, 'strip removes email and birth date from the public records');
ok(db.users[1111].bday === '03-07' && db.users_private[1111].email === 'a@x.com', 'strip keeps the month-day field and the private values');
ok(db.migration && db.migration.email_dob && db.migration.email_dob.stripped === 5, 'strip leaves a marker with the count');
r = await call('restore');
ok(r.body.ok === true && db.users[1111].email === 'a@x.com' && db.users[1111].birthdate === '1990-03-07' && db.users[4444].email === 'd@x.com', 'restore puts the values back');
ok(db.users[3333].email === undefined, 'restore leaves accounts with nothing alone');
ok(!leaks(r.text), 'restore answer holds no email or date');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
