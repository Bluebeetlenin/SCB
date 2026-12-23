// Per-visitor limits: wrong sign-ins across many accounts, and ban checks. Run: node worker/test/rate-limits.test.mjs
import { generateKeyPairSync, createHash } from 'node:crypto';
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
const post = async (path, body, ip) => (await worker.fetch(new Request('https://w.test' + path, { method: 'POST', headers: { Origin: 'https://socloudybro.vercel.app', 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), ENV)).status;
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const spent = () => Object.values(db.rate_limits.mint_fail_ip || {}).reduce((n, s) => n + s.count, 0);
reset({ 1111: { number: 1111, pwd: 'plain-right' } });
let codes = [];
for (let i = 0; i < 31; i++) codes.push(await post('/mint-token', { number: 5000 + i, password: 'guess' }, '1.1.1.1'));
ok(codes.slice(0, 30).every(c => c === 401), '30 wrong tries on different accounts are answered');
ok(codes[30] === 429, 'the 31st from the same visitor is refused');
ok(await post('/mint-token', { number: 5999, password: 'guess' }, '2.2.2.2') === 401, 'another visitor is not affected');
reset();
let st = [];
for (let i = 0; i < 121; i++) st.push(await post('/blacklist-check', { deviceId: 'device-abc123' }, '3.3.3.3'));
ok(st.slice(0, 120).every(c => c === 200), '120 ban checks in an hour are answered');
ok(st[120] === 429, 'the 121st is refused');
// A right password hands its slot back, so only failures add up.
const pwd = 'a'.repeat(64);
reset({ 1111: { number: 1111, pwd: 'v3$210000$c2FsdA==$' + createHash('sha256').update(pwd).digest('hex') } });
st = [];
for (let i = 0; i < 40; i++) st.push(await post('/mint-token', { number: 1111, password: pwd }, '4.4.4.4'));
ok(st.every(c => c === 200) && spent() === 0, '40 correct sign-ins in an hour all work and leave no count');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
