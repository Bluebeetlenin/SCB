// Tests POST /migrate/pwd (PASSWORD_HASH_PLAN.md step 2): owner only, dry counts only, copy never overwrites and marks only verified
// accounts, strip refuses until safe and is ONE request, restore undoes it, no answer holds a hash, and the Worker trusts a private
// hash for an OLD account only after the migration marker (a hash planted in users_private is not trusted).
// Run: node worker/test/migrate-pwd.test.mjs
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
const H = (salt) => 'v3$600000$' + salt + '$' + 'a'.repeat(64);
const OLD = Date.UTC(2026, 0, 1), NEW = Date.UTC(2026, 10, 1);
let db, patches; const reset = () => { patches = 0; db = {
  dev_unlock: { 2015: { until: Date.now() + 600000, at: 0 } },
  users: {
    1111: { number: 1111, createdAt: OLD, pwd: H('s1111') },
    2222: { number: 2222, createdAt: OLD, pwd: H('s2222') },
    3333: { number: 3333, createdAt: OLD }, // old, no password anywhere (e.g. Google only)
    4444: { number: 4444, createdAt: OLD, pwd: H('s4444') },
    5555: { number: 5555, createdAt: NEW }, // new: hash only in users_private
  },
  users_private: { 2222: { pwd: H('s2222') }, 4444: { pwd: H('DIFFERENT') }, 5555: { pwd: H('s5555') }, 3333: { pwd: H('planted') } }, rate_limits: {} }; };
function setPath(root, parts, val) {
  let parent = root; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
  const last = parts[parts.length - 1]; if (val === null) delete parent[last]; else parent[last] = val;
}
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com' && u.pathname.includes('securetoken')) return json({ keys: [jwk] });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean); const m = init.method || 'GET';
    if (m === 'PATCH') { patches++; const upd = JSON.parse(init.body); for (const [k, v] of Object.entries(upd)) setPath(db, k.split('/'), v); return json(upd); }
    let node = db; for (const p of parts) { node = node == null ? null : node[p]; }
    if (m === 'GET') return new Response(JSON.stringify(node ?? null), { status: 200, headers: { ETag: 'e1' } });
    if (m === 'PUT') { setPath(db, parts, JSON.parse(init.body)); return json(JSON.parse(init.body)); }
  }
  throw new Error('unexpected fetch ' + url);
};
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
let ipn = 1;
async function call(mode, who = 2015) {
  const res = await worker.fetch(new Request('https://w.test/migrate/pwd', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.' + (ipn++), Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify({ idToken: who ? token(who) : 'x', mode }) }), env);
  let text = await res.text(); let b = null; try { b = JSON.parse(text); } catch (e) {} return { status: res.status, body: b, text };
}
async function params(number) {
  const res = await worker.fetch(new Request('https://w.test/hash-params', { method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.' + (ipn++), Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify({ number }) }), env);
  return (await res.json()).password;
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const leaks = t => /v3\$600000|aaaaaaaa|planted|DIFFERENT/i.test(t);
let r;
reset();
r = await call('dry', 1111); ok(r.status === 403, 'a normal account is refused');
for (const m of ['copy', 'strip', 'restore']) { reset(); delete db.dev_unlock; r = await call(m); ok(r.status === 403 && patches === 0, m + ' needs the developer key'); }
reset();
r = await call('dry', null); ok(r.status === 401, 'no valid session is refused');
r = await call('nonsense'); ok(r.status === 400, 'an unknown mode is refused');
r = await call('dry');
ok(r.status === 200 && r.body.withPublic === 3 && r.body.missing === 1 && r.body.differing === 1 && r.body.marked === 0, 'dry run counts public hashes, one missing copy, one differing copy');
ok(!leaks(r.text), 'dry run answer holds no hash');
ok(db.users[1111].pwd && !db.users_private[1111], 'dry run changes nothing');
r = await call('strip'); ok(r.status === 409 && db.users[1111].pwd, 'strip refuses while a copy is missing or different');
// the login lookup before any marker
ok(!(await params(3333)), 'old account, no marker: a hash planted in users_private is NOT used');
ok((await params(5555)) && (await params(5555)).salt === 's5555', 'new account: the private hash is used as before');
ok((await params(1111)).salt === 's1111', 'public hash still wins');
r = await call('copy');
ok(r.body.ok === true && db.users_private[1111].pwd === H('s1111'), 'copy fills the missing private hash');
ok(db.users_private[4444].pwd === H('DIFFERENT'), 'copy never overwrites a different private hash');
ok(db.migration.pwd_moved[1111] === true && db.migration.pwd_moved[2222] === true && db.migration.pwd_moved[4444] === undefined, 'only verified accounts are marked (the differing one is not)');
ok(!leaks(r.text), 'copy answer holds no hash');
r = await call('strip'); ok(r.status === 409 && db.users[1111].pwd, 'strip still refuses while the difference is open');
db.users_private[4444].pwd = H('s4444'); // the owner settles it
r = await call('copy'); ok(db.migration.pwd_moved[4444] === true, 'a settled account is marked on the next copy');
r = await call('dry'); ok(r.body.missing === 0 && r.body.differing === 0, 'dry run is clean');
patches = 0; r = await call('strip');
ok(r.status === 200 && r.body.ok === true && r.body.changed === 3, 'strip runs when everything is copied and marked');
ok(patches === 1, 'strip is ONE database request, however many accounts');
ok(!db.users[1111].pwd && !db.users[2222].pwd && !db.users[4444].pwd, 'public hashes are gone');
ok(db.users_private[1111].pwd === H('s1111') && db.migration.pwd_moved[1111] === true, 'private hashes and markers stay');
ok(!leaks(r.text), 'strip answer holds no hash');
ok((await params(1111)).salt === 's1111' && (await params(4444)).salt === 's4444', 'after the strip an old account is read from the private hash (marker set)');
ok(!(await params(3333)), 'an unmarked old account still gets no planted hash');
r = await call('restore');
ok(r.body.ok === true && r.body.changed === 3 && db.users[1111].pwd === H('s1111') && db.users[4444].pwd === H('s4444'), 'restore puts the public hashes back');
ok(db.migration.pwd_moved[1111] === undefined, 'restore clears the markers it no longer needs');
ok(db.users_private[1111].pwd === H('s1111'), 'restore leaves the private hashes alone');
// Recovery answers: copied to the owner-only record, then only the question names stay shared.
reset();
db.users[1111].secQuestions = [{ q: 'Pet?', hash: H('a1') }, { q: 'Town?', hash: H('a2') }];
db.dev_unlock = { 2015: { until: Date.now() + 60000, at: 0 } };
r = await call('dry'); ok(r.body.answersPublic === 1 && !leaks(r.text), 'the dry run counts public recovery answers');
db.users_private[4444].pwd = H('s4444');
await call('copy'); ok(db.users_private[1111].secQuestions && db.users_private[1111].secQuestions[0].hash === H('a1'), 'copy saves the answers privately');
r = await call('strip'); ok(r.body.ok === true && db.users[1111].secQuestions.every(q => q.q && !q.hash), 'strip leaves only the question names on the shared list');
ok(db.users_private[1111].secQuestions[1].hash === H('a2') && !leaks(r.text), 'and keeps the private answers');
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
