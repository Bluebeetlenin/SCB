// Closed-app alerts: only a chat member can trigger one, blocks, mutes and quiet hours
// are respected, and nothing but the request itself goes to the push service.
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
// Run: node worker/test/push.test.mjs
const db = { users: { 1111: { number: 1111 }, 2222: { number: 2222 }, 3333: { number: 3333 } }, conversations: { grp_a: { memberSet: { 1111: true, 2222: true, 3333: true } } } };
const pushed = []; let gone = false;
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
  }
  if (u.hostname === 'fcm.googleapis.com') { pushed.push({ url: String(url), headers: init.headers, body: init.body }); return new Response(null, { status: gone ? 410 : 201 }); }
  throw new Error('unexpected fetch ' + url);
};
const vapid = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p', VAPID_PRIVATE_JWK: JSON.stringify(vapid), RATE_SALT: 'x' };
const call = async (path, b, e = env) => { const r = await worker.fetch(new Request('https://w.test' + path, b ? { method: 'POST', body: JSON.stringify(b) } : {}), e); return { s: r.status, d: await r.json() }; };
const now = Math.floor(Date.now() / 1000);
const as = n => token(n, now);
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r = await call('/push/key');
ok(r.s === 200 && Buffer.from(r.d.key, 'base64url').length === 65, 'the public key is served');
ok((await call('/push/key', null, { ...env, VAPID_PRIVATE_JWK: '' })).s === 503, 'no key configured is reported');
const ep = n => 'https://fcm.googleapis.com/fcm/send/device' + n;
ok((await call('/push/subscribe', { idToken: as(2222), endpoint: 'https://evil.test/x' })).s === 400, 'only real push services are accepted');
ok((await call('/push/subscribe', { idToken: 'nope', endpoint: ep(2) })).s === 401, 'signing up needs a sign-in');
r = await call('/push/subscribe', { idToken: as(2222), endpoint: ep(2) });
ok(r.s === 200 && Object.values(db.push_subs[2222].subs)[0].endpoint === ep(2), 'a device signs up');
await call('/push/subscribe', { idToken: as(3333), endpoint: ep(3), muted: ['grp_a'] });
ok((await call('/push/notify', { idToken: as(4444), chat: 'grp_a' })).s === 403 && !pushed.length, 'an outsider cannot trigger alerts');
ok((await call('/push/notify', { idToken: as(1111), chat: '../users' })).s === 400, 'a chat name cannot be a path');
r = await call('/push/notify', { idToken: as(1111), chat: 'grp_a' });
ok(r.d.sent === 1 && pushed.length === 1 && pushed[0].url === ep(2), 'a member is alerted and a muted chat stays quiet: ' + JSON.stringify(r.d));
ok(!pushed[0].body && /^vapid t=[\w.-]+, k=[\w-]+$/.test(pushed[0].headers.Authorization), 'the push carries no content and is signed');
r = await call('/push/notify', { idToken: as(1111), chat: 'grp_a' });
ok(r.d.sent === 0, 'a second message straight after does not alert again');
const again = () => { delete db.push_subs[2222].last; pushed.length = 0; return call('/push/notify', { idToken: as(1111), chat: 'grp_a' }); };
db.users[2222].blocked = [1111]; await again(); ok(!pushed.length, 'someone who blocked the sender is left alone');
delete db.users[2222].blocked;
const m = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
await call('/push/subscribe', { idToken: as(2222), endpoint: ep(2), quiet: { from: (m + 1430) % 1440, to: (m + 10) % 1440, offset: 0 } });
await again(); ok(!pushed.length, 'quiet hours hold');
await call('/push/subscribe', { idToken: as(2222), endpoint: ep(2) });
gone = true; await again(); ok(pushed.length === 1 && !Object.keys(db.push_subs[2222].subs || {}).length, 'a dead device is forgotten');
gone = false;
await call('/push/subscribe', { idToken: as(1111), endpoint: ep(3) });
ok(!Object.keys(db.push_subs[3333].subs || {}).length, 'a browser belongs to whoever used it last');
await call('/push/subscribe', { idToken: as(1111), endpoint: ep(3), off: true });
ok(!Object.keys(db.push_subs[1111].subs || {}).length, 'switching off removes the device');
await call('/push/subscribe', { idToken: as(2222), endpoint: ep(2) });
await call('/push/subscribe', { idToken: as(2222), endpoint: ep(4) });
await call('/push/subscribe', { idToken: as(2222), off: true, all: true });
ok(!db.push_subs[2222], 'deleting an account clears every device');
await call('/push/subscribe', { idToken: as(2222), endpoint: ep(2) });
db.users[2222].deleted = true; delete db.push_subs[2222].last; pushed.length = 0;
await call('/push/notify', { idToken: as(1111), chat: 'grp_a' });
ok(!pushed.length && !db.push_subs[2222], 'an account deleted by an admin is cleared, not alerted');
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
