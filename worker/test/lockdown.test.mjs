// Tests the Worker's lockdown routes: only the owner seals or releases, sealing refuses new sessions,
// the data is copied to the vault with checksums, and incident reports raise an alert.
// Run: node worker/test/lockdown.test.mjs
import './lib/etag.mjs';
import { generateKeyPairSync, createSign, createHash } from 'node:crypto';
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
let db; const reset = (extra = {}) => { db = { dev_unlock: { 2015: { until: Date.now() + 60000, at: 0 } }, users: { 1111: { number: 1111, name: 'A' }, 2222: { number: 2222, name: 'B' }, 2015: { number: 2015 } }, conversations: { c1: { key: 'c1' }, c2: { key: 'c2' } }, rate_limits: {}, ...extra }; };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com' && u.pathname.includes('securetoken')) return json({ keys: [jwk] });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    const m = init.method || 'GET';
    if (m === 'GET' && u.searchParams.get('shallow') === 'true' && parts.length === 0) return json(Object.fromEntries(Object.keys(db).map(k => [k, true])));
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1];
    if (m === 'GET') {
      let v = parent[last] ?? null;
      if (v && typeof v === 'object' && u.searchParams.get('orderBy')) {
        let keys = Object.keys(v).sort(); const st = u.searchParams.get('startAt'); if (st) keys = keys.filter(k => k >= JSON.parse(st));
        keys = keys.slice(0, Number(u.searchParams.get('limitToFirst') || keys.length)); v = Object.fromEntries(keys.map(k => [k, v[k]]));
      }
      return json(v);
    }
    if (m === 'PUT') { const val = JSON.parse(init.body); if (val === null) delete parent[last]; else parent[last] = val; return json(val); }
  }
  throw new Error('unexpected fetch ' + url);
};
const vault = new Map();
const R2 = { put: async (k, b) => { vault.set(k, Buffer.from(b)); }, head: async k => vault.has(k) ? { size: Buffer.byteLength(vault.get(k)) } : null };
const baseEnv = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
async function call(path, body, env = { ...baseEnv, SCB_VAULT: R2 }, ip = '203.0.113.9') {
  const res = await worker.fetch(new Request('https://w.test' + path, { method: 'POST', headers: { 'CF-Connecting-IP': ip, Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify(body) }), env);
  let b = null; try { b = await res.json(); } catch (e) {} return { status: res.status, body: b };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r;

console.log('who can seal the site');
reset();
r = await call('/lockdown/start', { idToken: token(1111) }); ok(r.status === 403 && !(db.lockdown && db.lockdown.active), 'an ordinary account cannot lock the site down');
r = await call('/lockdown/start', { idToken: 'garbage' }); ok(r.status === 401 && !db.lockdown, 'a bad sign-in token is refused');
r = await call('/lockdown/release', { idToken: token(1111) }); ok(r.status === 403, 'an ordinary account cannot release it either');

console.log('sealing');
reset(); vault.clear();
r = await call('/lockdown/start', { idToken: token(2015), reason: 'test' });
ok(r.status === 200 && db.lockdown && db.lockdown.active === true, 'the owner seals the site');
ok(db.lockdown_private && db.lockdown_private.by === '2015', 'the reason and who did it are kept in the owner-only record');
ok(r.body.vault === 'done' && vault.size >= 3, 'the data was copied to the vault (' + vault.size + ' pieces)');
const manifest = JSON.parse(vault.get(`vault/${db.lockdown.id}/manifest.json`) || 'null');
ok(manifest && manifest.pieces.length >= 2 && manifest.pieces.every(p => createHash('sha256').update(vault.get(p.key)).digest('hex') === p.sha256), 'every piece matches its recorded checksum');
ok(!JSON.stringify([...vault.keys()]).includes('lockdown'), 'the lockdown records themselves are not copied');
ok(db.users[1111] && db.conversations.c1, 'nothing was deleted from the database');

console.log('no new sessions while sealed');
r = await call('/mint-token', { number: 1111, password: 'x' }); ok(r.status === 503 && r.body.lockdown === true, 'an ordinary account cannot sign in');
r = await call('/mint-token', { number: 2015, password: 'x' }); ok(r.status !== 503, 'the owner is not refused by the lockdown');

console.log('vault problems never stop the seal');
reset(); vault.clear();
r = await call('/lockdown/start', { idToken: token(2015) }, baseEnv);
ok(r.status === 200 && db.lockdown.active === true && r.body.vault === 'failed' && /vault-not-configured/.test(r.body.error), 'with no vault the site is still sealed, and the owner is told the copy failed');

console.log('bigger data comes over in several calls');
reset({ conversations: Object.fromEntries(Array.from({ length: 1300 }, (_, i) => ['c' + String(i).padStart(5, '0'), { key: i }])) }); vault.clear();
r = await call('/lockdown/start', { idToken: token(2015) });
let loops = 0; while (r.body.vault === 'partial' && loops++ < 10) r = await call('/lockdown/vault', { idToken: token(2015) });
const m2 = JSON.parse(vault.get(`vault/${db.lockdown.id}/manifest.json`) || 'null');
ok(m2 && m2.pieces.filter(p => p.node === 'conversations').reduce((a, p) => a + p.count, 0) === 1300, 'all 1300 chats were copied, none twice or missed');
r = await call('/lockdown/vault', { idToken: token(1111) }); ok(r.status === 403, 'only the owner can continue the copy');

console.log('releasing');
r = await call('/lockdown/release', { idToken: token(2015) }); ok(r.status === 200 && db.lockdown.active === false, 'the owner brings the site back');
r = await call('/lockdown/vault', { idToken: token(2015) }); ok(r.status === 409, 'there is nothing to copy once it is released');

console.log('incident reports');
reset();
for (let i = 0; i < 4; i++) r = await call('/security-incident', { idToken: token(1111 + i), kind: 'file-blocked', reason: 'script in file' }, undefined, '198.51.100.' + i);
ok(db.security_alert && db.security_alert.count === 4 && db.security_alert.active === false, 'four reports are recorded but do not yet raise the alert');
r = await call('/security-incident', { idToken: token(5555), kind: 'text:markup', reason: 'x'.repeat(500) }, undefined, '198.51.100.77');
ok(db.security_alert.active === true && db.security_alert.count === 5, 'the fifth report in ten minutes raises the alert for the owner');
const inc = Object.values(db.security_incidents); ok(inc.length === 5 && inc.every(i => i.reason.length <= 120), 'incidents keep only short facts');
ok(!db.lockdown || db.lockdown.active !== true, 'an alert never locks the site by itself (the owner decides)');
r = await call('/security-incident', { idToken: 'bad', kind: 'x' }); ok(r.status === 401, 'a report needs a real sign-in');

console.log('download without R2');
reset();
r = await call('/lockdown/export', { idToken: token(1111) }); ok(r.status === 403, 'an ordinary account cannot download the data');
r = await call('/lockdown/export', {}); ok(r.status === 401, 'no sign-in, no download');
r = await call('/lockdown/export', { idToken: token(2015) }, { ...baseEnv }); ok(r.status === 200 && r.body.nodes.includes('users') && r.body.nodes.includes('conversations'), 'the owner gets the node list with no R2 bucket set up');
r = await call('/lockdown/export', { idToken: token(2015), node: 'conversations' }, { ...baseEnv }); ok(r.status === 200 && Object.keys(r.body.data).length === 2 && r.body.next === null, 'the owner gets a page of data');
r = await call('/lockdown/export', { idToken: token(2015), node: '../x' }, { ...baseEnv }); ok(r.status === 400, 'a bad node name is refused');

console.log('Backblaze B2 copy (encrypted)');
{
  const { createHmac, createDecipheriv, randomBytes } = await import('node:crypto');
  const b2 = new Map(); const seen = [];
  const dbFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname !== 's3.eu-central-003.backblazeb2.com') return dbFetch(url, init);
    const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    seen.push({ method: init.method, path: u.pathname, h });
    if (init.method === 'PUT') { b2.set(u.pathname, Buffer.from(init.body)); return new Response('', { status: 200 }); }
    if (init.method === 'HEAD') return b2.has(u.pathname) ? new Response(null, { status: 200, headers: { 'content-length': String(b2.get(u.pathname).length) } }) : new Response(null, { status: 404 });
    return new Response('', { status: 400 });
  };
  const encKey = randomBytes(32);
  const env = { ...baseEnv, B2_KEY_ID: 'KEYID', B2_APP_KEY: 'APPSECRET', B2_BUCKET: 'scb-vault', B2_ENDPOINT: 's3.eu-central-003.backblazeb2.com', VAULT_ENC_KEY: encKey.toString('base64') };
  reset(); r = await call('/lockdown/start', { idToken: token(2015), reason: 'b2' }, env);
  ok(r.body.vault === 'done' && b2.size >= 3, 'the copy reaches the B2 bucket (' + b2.size + ' objects)');
  // check the signature with an independent calculation
  const q = seen.find(x => x.method === 'PUT'); const a = q.h.authorization;
  const sigGiven = /Signature=([0-9a-f]+)/.exec(a)[1]; const names = /SignedHeaders=([^,]+)/.exec(a)[1].split(';');
  const sha = x => createHash('sha256').update(x).digest('hex'); const amz = q.h['x-amz-date']; const day = amz.slice(0, 8);
  const canon = ['PUT', q.path, '', ...names.map(n => n + ':' + (n === 'host' ? 's3.eu-central-003.backblazeb2.com' : q.h[n])), '', names.join(';'), q.h['x-amz-content-sha256']].join('\n');
  let k = createHmac('sha256', 'AWS4APPSECRET').update(day).digest(); for (const part of ['eu-central-003', 's3', 'aws4_request']) k = createHmac('sha256', k).update(part).digest();
  const expect = createHmac('sha256', k).update(['AWS4-HMAC-SHA256', amz, `${day}/eu-central-003/s3/aws4_request`, sha(canon)].join('\n')).digest('hex');
  ok(sigGiven === expect, 'the request signature matches an independent calculation');
  ok(a.includes('Credential=KEYID/'), 'the key ID is sent, the secret key is not');
  ok(!seen.some(x => JSON.stringify(x).includes('APPSECRET')), 'the secret key never appears in a request');
  const obj = [...b2.entries()].find(([path]) => path.includes('/users/')); const buf = obj[1];
  ok(!buf.toString('utf8').includes('"node"'), 'stored data is not readable text');
  const d = createDecipheriv('aes-256-gcm', encKey, buf.subarray(0, 12)); d.setAuthTag(buf.subarray(buf.length - 16));
  const plain = Buffer.concat([d.update(buf.subarray(12, buf.length - 16)), d.final()]).toString('utf8');
  ok(JSON.parse(plain).node === 'users', 'it decrypts with the key kept by the owner');
  const mani = [...b2.entries()].find(([path]) => path.endsWith('manifest.json'))[1];
  { const d2 = createDecipheriv('aes-256-gcm', encKey, mani.subarray(0, 12)); d2.setAuthTag(mani.subarray(mani.length - 16)); const mj = JSON.parse(Buffer.concat([d2.update(mani.subarray(12, mani.length - 16)), d2.final()]).toString()); ok(mj.pieces.length >= 2 && mj.pieces.every(p => b2.has('/scb-vault/' + p.key) && sha(b2.get('/scb-vault/' + p.key)) === p.sha256), 'the encrypted manifest lists every object with a matching checksum'); }
  globalThis.fetch = dbFetch;
}

console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
