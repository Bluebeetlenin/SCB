// Auto-removal of unused accounts runs on the server: it picks who is due, nobody else can.
// Run: node worker/test/self-destruct.test.mjs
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
function token(number) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })) + '.' + b64u(JSON.stringify({ iss: 'https://securetoken.google.com/p', aud: 'p', iat: now - 5, exp: now + 3000, sub: 'u' + number, firebase: { sign_in_provider: 'custom' }, number: String(number) }));
  return body + '.' + createSign('RSA-SHA256').update(body).sign(fb.privateKey).toString('base64url');
}
const DAY = 86400000, old = Date.now() - 200 * DAY;
const db = { users: {
  2015: { number: 2015, selfDestructMonths: 1, lastActive: old },
  1111: { number: 1111, name: 'Gone', email: 'g@x.com', pwd: 'h', selfDestructMonths: 3, lastActive: old, lastSeen: old, createdAt: old },
  2222: { number: 2222, name: 'Seen lately', selfDestructMonths: 3, lastActive: old, lastSeen: Date.now() - DAY, createdAt: old },
  3333: { number: 3333, name: 'Never asked', lastActive: old, createdAt: old }
}, users_private: { 1111: { pwd: 'h' }, 2222: { pwd: 'h' } } };
const at = parts => parts.reduce((n, p) => (n == null ? null : n[p]), db);
function put(parts, val) { let n = db; for (let i = 0; i < parts.length - 1; i++) n = (n[parts[i]] ??= {}); const k = parts.at(-1); if (val === null) delete n[k]; else n[k] = val; }
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [jwk] });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean); const m = init.method || 'GET';
    if (m === 'GET') return json(at(parts) ?? null);
    if (m === 'PUT') { put(parts, JSON.parse(init.body)); return json({}); }
    if (m === 'POST') { put([...parts, 'k' + Object.keys(at(parts) || {}).length], JSON.parse(init.body)); return json({ name: 'k' }); }
    if (m === 'PATCH') { for (const [k, v] of Object.entries(JSON.parse(init.body))) put([...parts, ...k.split('/')], v); return json({}); }
  }
  throw new Error('unexpected fetch ' + url);
};
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
const call = async body => { const res = await worker.fetch(new Request('https://w.test/admin/self-destruct', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.5' }, body: JSON.stringify(body) }), env); return { status: res.status, body: await res.json() }; };
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r = await call({ idToken: token(1111) }); ok(r.status === 403 && !db.users[1111].deleted, 'only the site owner can start it');
r = await call({ idToken: token(2015), number: 3333 });
ok(r.status === 200 && r.body.destroyed === 1, 'one account is due: ' + JSON.stringify(r.body));
ok(db.users[1111].deleted === true && db.users[1111].name === 'Deleted User' && !db.users[1111].pwd && !db.users[1111].email && !db.users_private[1111], 'it is emptied, private record included');
ok(!db.users[2222].deleted && !db.users[3333].deleted && !db.users[2015].deleted, 'an account seen lately, one that never asked and the owner are left alone');
ok(Object.values(db.admin_site.self_destructed_log).length === 1 && Object.values(db.admin_site.self_destructed_log)[0].name === 'Gone', 'and the removal is logged');
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
