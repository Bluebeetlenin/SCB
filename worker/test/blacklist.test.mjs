// Tests the Worker's blacklist routes. Run: node worker/test/blacklist.test.mjs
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

let db; const reset = (bl = {}) => { db = { blacklist: bl, rate_limits: {} }; };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1]; const m = init.method || 'GET';
    if (m === 'GET') return json(parent[last] ?? null);
    if (m === 'PUT') { parent[last] = JSON.parse(init.body); return json(parent[last]); }
    if (m === 'DELETE') { delete parent[last]; return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
async function call(path, body, ip = '203.0.113.7', envExtra = {}) {
  const headers = {}; if (ip) headers['CF-Connecting-IP'] = ip;
  const res = await worker.fetch(new Request('https://w.test' + path, { method: 'POST', headers, body: JSON.stringify(body) }), { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p', ...envExtra });
  return { status: res.status, body: await res.json() };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };

console.log('check');
reset({ dev_blocked1: { deviceId: 'dev_blocked1', ip: '198.51.100.9', reason: 'underage_signup' } });
let r = await call('/blacklist-check', { deviceId: 'dev_blocked1' }); ok(r.status === 200 && r.body.blocked === true, 'a listed device is blocked');
r = await call('/blacklist-check', { deviceId: 'dev_fresh01' }, '198.51.100.9'); ok(r.body.blocked === true, 'a listed IP is blocked');
r = await call('/blacklist-check', { deviceId: 'dev_fresh01' }); ok(r.status === 200 && r.body.blocked === false, 'an unlisted device and IP is not blocked');
r = await call('/blacklist-check', { deviceId: 'dev_fresh01', ip: '198.51.100.9' }); ok(r.body.blocked === false, 'an IP sent in the body is ignored (only the real caller IP counts)');
ok(Object.keys(r.body).join() === 'blocked', 'the reply holds nothing but yes/no');
r = await call('/blacklist-check', {}); ok(r.status === 400, 'a missing device id is refused');
r = await call('/blacklist-check', { deviceId: '../users' }); ok(r.status === 400, 'a device id that is not a plain id is refused');
reset([{ deviceId: 'legacy_dev1', ip: null }]); r = await call('/blacklist-check', { deviceId: 'legacy_dev1' }); ok(r.body.blocked === true, 'an older array-shaped list still works');

console.log('add');
reset(); r = await call('/blacklist-add', { deviceId: 'dev_new0001' }, '192.0.2.50');
ok(r.status === 200 && db.blacklist.dev_new0001 && db.blacklist.dev_new0001.ip === '192.0.2.50' && db.blacklist.dev_new0001.reason === 'underage_signup', 'adds the caller\'s own device and IP');
await call('/blacklist-add', { deviceId: 'dev_new0001' }, '192.0.2.50'); ok(Object.keys(db.blacklist).length === 1, 'adding the same device again does not duplicate');
r = await call('/blacklist-add', { deviceId: 'dev_new0002', ip: '8.8.8.8' }, '192.0.2.51'); ok(db.blacklist.dev_new0002.ip === '192.0.2.51', 'an IP in the body cannot be used to block someone else');
r = await call('/blacklist-add', { deviceId: 'x/../y' }); ok(r.status === 400, 'a bad device id is refused');
reset(); const st = []; for (let i = 0; i < 7; i++) st.push((await call('/blacklist-add', { deviceId: 'dev_flood0' + i }, '192.0.2.99')).status);
ok(st.slice(0, 5).every(s => s === 200) && st[5] === 429 && st[6] === 429, 'limited to 5 per hour per IP: ' + st.join(','));
r = await call('/blacklist-add', { deviceId: 'dev_other001' }, '192.0.2.100'); ok(r.status === 200, 'a different IP is not affected by that limit');

console.log('optional retention');
const old = Date.now() - 400 * 86400000, recent = Date.now() - 10 * 86400000;
reset({ dev_old00001: { deviceId: 'dev_old00001', ip: '198.51.100.20', blockedAt: old }, dev_new00001: { deviceId: 'dev_new00001', ip: '198.51.100.21', blockedAt: recent }, dev_nodate01: { deviceId: 'dev_nodate01', ip: null } });
r = await call('/blacklist-check', { deviceId: 'dev_old00001' }, '203.0.113.7', {}); ok(r.body.blocked === true, 'not set: an old entry still blocks (the default is unchanged)');
r = await call('/blacklist-check', { deviceId: 'dev_old00001' }, '203.0.113.7', { BLACKLIST_TTL_DAYS: '365' }); ok(r.body.blocked === false, 'set to 365 days: a 400-day-old entry no longer blocks');
ok(!db.blacklist.dev_old00001, 'and it is deleted');
r = await call('/blacklist-check', { deviceId: 'dev_new00001' }, '203.0.113.7', { BLACKLIST_TTL_DAYS: '365' }); ok(r.body.blocked === true, 'a recent entry still blocks');
r = await call('/blacklist-check', { deviceId: 'dev_nodate01' }, '203.0.113.7', { BLACKLIST_TTL_DAYS: '365' }); ok(r.body.blocked === true, 'an older entry with no date is kept (it cannot be aged)');
r = await call('/blacklist-check', { deviceId: 'dev_fresh01' }, '198.51.100.21', { BLACKLIST_TTL_DAYS: '365' }); ok(r.body.blocked === true, 'a recent entry still blocks by IP');
r = await call('/blacklist-check', { deviceId: 'dev_fresh01' }, '203.0.113.7', { BLACKLIST_TTL_DAYS: 'abc' }); ok(r.status === 200, 'a nonsense setting is ignored, not an error');
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
