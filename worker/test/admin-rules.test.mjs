// The Rules Manager route: owner only, saves what is live before publishing, refuses open rules.
// Run: node worker/test/admin-rules.test.mjs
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
  const claims = { iss: 'https://securetoken.google.com/p', aud: 'p', iat: now - 5, auth_time: now - 5, exp: now + 3000, sub: 'u' + number, firebase: { sign_in_provider: 'custom' }, number: String(number) };
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  return h + '.' + p + '.' + createSign('RSA-SHA256').update(h + '.' + p).sign(fb.privateKey).toString('base64url');
}
let live = '{"rules":{".read":false}}', db = {}, refuse = false;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com' && u.pathname.includes('securetoken')) return json({ keys: [jwk] });
  if (u.pathname === '/.settings/rules.json') {
    if (init.method === 'PUT') { if (refuse) return json({ error: 'syntax error' }, 400); live = init.body; return json({ status: 'ok' }); }
    return new Response(live);
  }
  const key = u.pathname.replace(/\.json$/, '').slice(1);
  if (init.method === 'PUT') { const v = JSON.parse(init.body); db[key] = v && v['.sv'] ? (db[key] || 0) + v['.sv'].increment : v; return json(db[key]); }
  return json(db[key] ?? null);
};
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p', FIREBASE_DB_URL: 'https://x.europe-west1.firebasedatabase.app' };
const call = async (who, body, extra = {}) => {
  const r = await worker.fetch(new Request('https://w/admin/rules', { method: 'POST', body: JSON.stringify({ idToken: token(who), ...body }) }), { ...env, ...extra });
  return { status: r.status, data: await r.json() };
};
const made = await worker.fetch(new Request('https://w/admin/devkey', { method: 'POST', body: JSON.stringify({ idToken: token(2015), action: 'create' }) }), env);
const devKey = (await made.json()).code;
const first = live, next = '{\n // comment\n "rules": { ".read": false, "a": { ".read": "auth != null" } } }';
ok((await call(1111, { action: 'get' })).status === 403, 'another account cannot read the rules');
ok((await call(1111, { action: 'publish', devKey, rules: next })).status === 403 && live === first, 'or publish them');
ok((await call(2015, { action: 'get' })).data.rules === first, 'the owner reads the live rules');
ok((await call(2015, { action: 'publish', devKey, rules: '{"rules":{".write":true}}' })).status === 400 && live === first, 'rules open to everyone are refused');
ok((await call(2015, { action: 'publish', devKey, rules: 'nonsense' })).status === 400 && live === first, 'broken JSON is refused');
ok((await call(2015, { action: 'publish', devKey, rules: next })).status === 200 && live === next, 'the owner publishes, comments and all');
ok(db['rules_backups/latest'].rules === first, 'what was live is saved first');
ok((await call(2015, { action: 'previous' })).data.rules === first, 'and can be loaded again');
refuse = true; const r = await call(2015, { action: 'publish', devKey, rules: next }); refuse = false;
ok(r.status === 400 && /syntax error/.test(r.data.error), 'what Firebase says about bad rules reaches the owner');
ok((await call(2015, { action: 'publish', rules: first, devKey: '' })).status === 403 && live === next, 'publishing without the developer key is refused');
ok((await call(2015, { action: 'publish', devKey, rules: first })).status === 200 && live === first, 'and with it works');
console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
