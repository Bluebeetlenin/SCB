// Tests the Worker's blacklist routes. Run: node worker/test/blacklist.test.mjs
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

let db, etags;
const reset = (users, priv = {}) => { db = { users, users_private: priv, rate_limits: {} }; etags = new Map(); };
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
    if (m === 'DELETE') { delete parent[last]; return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
const ENV = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
async function call(path, body, ip = '203.0.113.7', env = {}) {
  const res = await worker.fetch(new Request('https://w.test' + path, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), { ...ENV, ...env });
  return { status: res.status, body: await res.json() };
}
const sha = b => createHash('sha256').update(b).digest();
const SITE = 'socloudybro.vercel.app', ORIGIN = 'https://' + SITE;
const keyA = generateKeyPairSync('ec', { namedCurve: 'P-256' }), keyB = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const spki = k => k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const entry = (id, k) => ({ id, publicKeySpki: spki(k), name: 'Phone', createdAt: 1 });
async function assertion({ key = keyA, credId = 'cred-A', origin = ORIGIN, flags = 0x05, tamperChallenge = false } = {}) {
  const ch = await (await worker.fetch(new Request('https://w.test/passkey-challenge'), ENV)).json();
  const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: tamperChallenge ? 'AAAA' : ch.challenge, origin }));
  const authData = Buffer.concat([sha(Buffer.from(SITE)), Buffer.from([flags]), Buffer.alloc(4)]);
  const signature = createSign('SHA256').update(Buffer.concat([authData, sha(clientData)])).sign(key.privateKey);
  return { credentialId: credId, clientDataJSON: clientData.toString('base64'), authenticatorData: authData.toString('base64'), signature: signature.toString('base64'), challengeToken: ch.challengeToken };
}
const mint = async (a, env = {}) => call('/mint-token', { number: 1111, passkeyAssertion: a }, '203.0.113.7', env);
const base = (extra = {}) => ({ number: 1111, email: 'a@x.com', ...extra });
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r, a;

console.log('signing in with a passkey');
reset({ 1111: base({ passkeys: [entry('cred-A', keyA)] }) }); r = await mint(await assertion());
ok(r.status === 200 && r.body.token, 'passkey on the shared record: signs in (the unchanged path)');
reset({ 1111: base() }, { 1111: { passkeys: [entry('cred-A', keyA)] } }); r = await mint(await assertion());
ok(r.status === 200 && r.body.token, 'passkey only in the owner-only area: signs in');
ok(db.users[1111].passkeys === undefined, 'and the Worker does not copy it back onto the shared record');
reset({ 1111: base() }, { 1111: { passkeys: { 0: entry('cred-A', keyA) } } }); r = await mint(await assertion());
ok(r.status === 200, 'a list stored with numbered keys works too');
reset({ 1111: base() }, { 1111: { passkeys: [entry('cred-A', keyA), entry('cred-C', keyB)] } }); r = await mint(await assertion({ key: keyB, credId: 'cred-C' }));
ok(r.status === 200, 'the second of two passkeys works');

console.log('things that must be refused');
reset({ 1111: base() }, { 1111: { passkeys: [entry('cred-A', keyA)] } }); a = await assertion(); await mint(a); r = await mint(a);
ok(r.status === 401 && !r.body.token, 'the same sign-in sent twice (a replay)');
reset({ 1111: base() }, { 1111: { passkeys: [entry('cred-A', keyA)] } }); r = await mint(await assertion({ key: keyB }));
ok(r.status === 401, 'signed with a different key');
reset({ 1111: base() }, { 1111: { passkeys: [entry('cred-A', keyA)] } }); r = await mint(await assertion({ credId: 'cred-OTHER' }));
ok(r.status === 401, 'a credential that is not on this account');
reset({ 1111: base() }); r = await mint(await assertion());
ok(r.status === 401, 'an account with no passkeys anywhere');
reset({ 1111: base() }, { 1111: { passkeys: [entry('cred-A', keyA)] } }); r = await mint(await assertion({ origin: 'https://evil.example' }));
ok(r.status === 401, 'from another site');
reset({ 1111: base() }, { 1111: { passkeys: [entry('cred-A', keyA)] } }); r = await mint(await assertion({ tamperChallenge: true }));
ok(r.status === 401, 'a challenge that is not the one issued');
reset({ 1111: base() }, { 1111: { passkeys: [entry('cred-A', keyA)] } }); r = await mint(await assertion({ flags: 0x01 }));
ok(r.status === 401, 'without the device confirming who is there');
reset({ 2222: base({ number: 2222 }), 1111: base() }, { 2222: { passkeys: [entry('cred-A', keyA)] } }); r = await mint(await assertion());
ok(r.status === 401, 'another account\'s passkey cannot sign into this one');

console.log('2FA does not apply to passkeys (as in the app today)');
reset({ 1111: base({ totpEnabled: true, totpSecret: 'JBSWY3DPEHPK3PXP' }) }, { 1111: { passkeys: [entry('cred-A', keyA)] } }); r = await mint(await assertion(), { ENFORCE_2FA: '1' });
ok(r.status === 200 && r.body.token, 'a passkey sign-in is not asked for a code');

console.log('the options route (what the sign-in screen asks before anyone is signed in)');
reset({ 1111: base(), 2222: base({ number: 2222, passkeys: [entry('legacy-1', keyB)] }), 3333: base({ number: 3333, banned: true }), 4444: base({ number: 4444, deleted: true }), 5555: base({ number: 5555 }) },
      { 1111: { passkeys: [entry('cred-A', keyA), entry('cred-C', keyB)] }, 3333: { passkeys: [entry('b1', keyA)] }, 4444: { passkeys: [entry('d1', keyA)] } });
r = await call('/passkey-options', { number: 1111 }); ok(r.status === 200 && r.body.credentialIds.join() === 'cred-A,cred-C', 'private passkeys: their credential ids');
r = await call('/passkey-options', { number: 2222 }); ok(r.body.credentialIds.join() === 'legacy-1', 'passkeys still on the shared record: their ids');
ok(JSON.stringify(r.body).indexOf('publicKeySpki') < 0 && Object.keys(r.body).join() === 'credentialIds', 'only credential ids come back, never a public key or any other field');
for (const [n, label] of [[3333, 'a banned account'], [4444, 'a deleted account'], [5555, 'an account with none'], [9999, 'no such account']]) {
  r = await call('/passkey-options', { number: n }); ok(r.status === 200 && r.body.credentialIds.length === 0, label + ': an empty list (same answer for all four)');
}
r = await call('/passkey-options', {}); ok(r.status === 400, 'a missing number is refused');
r = await call('/passkey-options', { number: 'x' }); ok(r.status === 400, 'a non-number is refused');
reset({ 1111: base() }); const st = []; for (let i = 0; i < 62; i++) st.push((await call('/passkey-options', { number: 1111 }, '192.0.2.66')).status);
ok(st.slice(0, 60).every(s => s === 200) && st[60] === 429, 'limited to 60 requests per hour per IP');
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
