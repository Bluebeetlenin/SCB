// POST /number-free answers only about the numbers asked for, never the account list.
// Run: node worker/test/number-free.test.mjs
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
async function call(body) {
  const res = await worker.fetch(new Request('https://w.test/number-free', { method: 'POST', headers: { Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify(body) }), ENV);
  let b = null; try { b = await res.json(); } catch (e) {} return { status: res.status, body: b };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
reset({ 9500: { number: 9500, name: 'Secret Name' }, 9502: { deleted: true } });
db.admin_site = { reserved_numbers: [9503] };
let r = await call({ numbers: [9500, 9501, 9502, 9503, 2015] });
ok(r.status === 200 && JSON.stringify(r.body.free) === '[9501]', 'taken, deleted, reserved and owner numbers are not free');
ok(!JSON.stringify(r.body).includes('Secret'), 'nothing about an account is returned');
for (const [bad, why] of [[{}, 'no numbers'], [{ numbers: [] }, 'an empty list'], [{ numbers: Array(13).fill(9000) }, 'more than 12'], [{ numbers: ['9500'] }, 'text'], [{ numbers: [5] }, 'out of range']]) ok((await call(bad)).status === 400, 'refuses ' + why);
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
