// Tests the Worker's blacklist routes. Run: node worker/test/blacklist.test.mjs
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

const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const AUD = readFileSync(join(here, '..', 'worker.js'), 'utf8').match(/GOOGLE_CLIENT_ID\s*=\s*'([^']+)'/)[1];
function proof(email, over = {}) {
  const now = Math.floor(Date.now() / 1000), b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = b({ alg: 'RS256', kid: 'g1' }) + '.' + b({ iss: 'https://accounts.google.com', aud: AUD, sub: 's1', iat: now - 5, exp: now + 3000, email, email_verified: true, ...over });
  return body + '.' + createSign('RSA-SHA256').update(body).sign(google.privateKey).toString('base64url');
}
let db; const reset = (bl = {}) => { db = { blacklist: bl, rate_limits: {} }; };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [{ ...google.publicKey.export({ format: 'jwk' }), kid: 'g1' }] });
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
async function call(path, body, ip = '203.0.113.7', envExtra = {}, ua = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/120.0.0.0 Mobile') {
  const headers = { 'User-Agent': ua }; if (ip) headers['CF-Connecting-IP'] = ip;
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

console.log('v2 (experimental, BLACKLIST_V2=1)');
const V2 = { BLACKLIST_V2: '1' }; const PX7 = { lang: 'en-US', screen: '412x915' }; const IPH = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/605.1.15';
reset(); await call('/blacklist-add', { deviceId: 'dev_kid00001', email: 'victim@example.com', ...PX7 }, '192.0.2.10', V2);
ok(!db.blacklist.dev_kid00001.emailHash, 'an email nobody proved is not banned');
reset(); await call('/blacklist-add', { deviceId: 'dev_kid00001', email: 'victim@example.com', googleCredential: proof('attacker@example.com'), ...PX7 }, '192.0.2.10', V2);
ok(!db.blacklist.dev_kid00001.emailHash, 'proof of another email does not ban this one');
reset(); r = await call('/blacklist-add', { deviceId: 'dev_kid00001', email: 'Kid@Example.com', googleCredential: proof('kid@example.com'), ...PX7 }, '192.0.2.10', V2);
const e = db.blacklist.dev_kid00001;
ok(e && e.emailHash && e.clue && e.ipUntil > Date.now() + 6 * 86400000 && e.ipUntil < Date.now() + 8 * 86400000, 'stores a hashed email, a clue and a 7-day IP expiry');
ok(!JSON.stringify(db).toLowerCase().includes('kid@example.com'), 'the raw email is never stored');
r = await call('/blacklist-check', { deviceId: 'dev_kid00001', ...PX7 }, '10.0.0.1', V2); ok(r.body.blocked === true, 'the same device is still blocked, any network');
r = await call('/blacklist-check', { deviceId: 'dev_kid00001', lang: 'en-US', screen: '390x844' }, '10.0.0.1', V2, IPH); ok(r.body.blocked === false, 'another kind of device on another network is not blocked by the id alone');
r = await call('/blacklist-check', { deviceId: 'dev_new00009', email: 'kid@example.com' }, '10.0.0.1', V2); ok(r.body.blocked === true, 'a new device with the same email (any case) is blocked');
r = await call('/blacklist-check', { deviceId: 'dev_new00009', email: 'other@example.com', ...PX7 }, '192.0.2.10', V2); ok(r.body.blocked === true, 'same IP and same kind of device: blocked');
r = await call('/blacklist-check', { deviceId: 'dev_new00009', email: 'other@example.com', lang: 'en-US', screen: '390x844' }, '192.0.2.10', V2, IPH); ok(r.body.blocked === false, 'same IP, different kind of device: let through');
r = await call('/blacklist-check', { deviceId: 'dev_new00009', ...PX7 }, '192.0.2.10', {}); ok(r.body.blocked === true, 'flag off: the IP still blocks any device (old behaviour unchanged)');
reset({ dev_kid00001: { ...e, blockedAt: Date.now() - 8 * 86400000, ipUntil: Date.now() - 86400000 } });
r = await call('/blacklist-check', { deviceId: 'dev_new00009', ...PX7 }, '192.0.2.10', V2); ok(r.body.blocked === false, 'after 7 days the IP no longer blocks');
r = await call('/blacklist-check', { deviceId: 'dev_kid00001', ...PX7 }, '10.0.0.1', V2); ok(r.body.blocked === true, 'but the device still does');
reset({ dev_legacy01: { deviceId: 'dev_legacy01', ip: '192.0.2.77', blockedAt: Date.now() - 86400000 } });
r = await call('/blacklist-check', { deviceId: 'dev_x0000001', ...PX7 }, '192.0.2.77', V2); ok(r.body.blocked === true, 'an old entry with no clue keeps a short IP ban');
reset({ dev_legacy02: { deviceId: 'dev_legacy02', ip: '192.0.2.78', blockedAt: Date.now() - 400 * 86400000 } });
r = await call('/blacklist-check', { deviceId: 'dev_x0000001', ...PX7 }, '192.0.2.78', V2); ok(r.body.blocked === false, 'a year-old IP-only entry no longer blocks other devices');
r = await call('/blacklist-check', { deviceId: 'dev_x0000001', email: 'not-an-email', lang: 'x'.repeat(500), screen: '<script>' }, '10.0.0.5', V2); ok(r.status === 200 && r.body.blocked === false, 'junk email/lang/screen is ignored, not an error');
r = await call('/blacklist-check', { deviceId: 'dev_x0000001', email: 'kid@example.com' }, '10.0.0.5', V2); ok(Object.keys(r.body).join() === 'blocked', 'the reply is still only yes/no');

console.log('a length chosen per ban');
const D=86400000, nowT=Date.now();
reset({ dev_a0000001: { deviceId: 'dev_a0000001', ip: null, blockedAt: nowT - 500 * D, permanent: true }, dev_b0000001: { deviceId: 'dev_b0000001', ip: null, blockedAt: nowT - 5 * D, expiresAt: nowT - D }, dev_c0000001: { deviceId: 'dev_c0000001', ip: null, blockedAt: nowT - 500 * D, expiresAt: nowT + 5 * D } });
r = await call('/blacklist-check', { deviceId: 'dev_a0000001' }, '10.1.1.1', { BLACKLIST_TTL_DAYS: '365' }); ok(r.body.blocked === true, 'permanent beats the global limit');
r = await call('/blacklist-check', { deviceId: 'dev_b0000001' }, '10.1.1.1', {}); ok(r.body.blocked === false && !db.blacklist.dev_b0000001, 'a ban past its own end date lifts (even with no global limit) and is deleted');
r = await call('/blacklist-check', { deviceId: 'dev_c0000001' }, '10.1.1.1', { BLACKLIST_TTL_DAYS: '365' }); ok(r.body.blocked === true, 'its own future end date beats an older global cutoff');
reset(); db.admin_site = { ban_settings: { defaultDays: 30 } };
await call('/blacklist-add', { deviceId: 'dev_new10001' }, '192.0.2.61'); let ee = db.blacklist.dev_new10001;
ok(ee.expiresAt > nowT + 29 * D && ee.expiresAt < nowT + 31 * D && !ee.permanent, 'a new ban takes the owner\'s default length (30 days)');
reset(); db.admin_site = { ban_settings: { defaultDays: 0 } }; await call('/blacklist-add', { deviceId: 'dev_new10002' }, '192.0.2.62');
ok(db.blacklist.dev_new10002.permanent === true, 'default 0 means permanent');
reset(); await call('/blacklist-add', { deviceId: 'dev_new10003' }, '192.0.2.63');
ok(db.blacklist.dev_new10003.expiresAt === undefined && !db.blacklist.dev_new10003.permanent, 'no setting: no length of its own (as before)');
reset(); db.admin_site = { ban_settings: { defaultDays: 'x' } }; await call('/blacklist-add', { deviceId: 'dev_new10004' }, '192.0.2.64');
ok(db.blacklist.dev_new10004.expiresAt === undefined, 'a nonsense setting is ignored');
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
