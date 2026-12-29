// Tests the Worker's blacklist routes. Run: node worker/test/blacklist.test.mjs
import './lib/etag.mjs';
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

let db; const reset = (reports = {}, flags = {}) => { db = { reports, spam_flags: flags, rate_limits: {} }; };
let pushN = 0;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1]; const m = init.method || 'GET';
    if (m === 'GET') {
      let v = parent[last] ?? null;
      const ob = u.searchParams.get('orderBy'), eq = u.searchParams.get('equalTo');
      if (ob && eq !== null && v) { const key = JSON.parse(ob); v = Object.fromEntries(Object.entries(v).filter(([, x]) => String(x[key]) === eq)); }
      return json(v);
    }
    if (m === 'PUT') { parent[last] = JSON.parse(init.body); return json(parent[last]); }
    if (m === 'POST') { if (parent[last] == null) parent[last] = {}; const id = '-p' + (pushN++); parent[last][id] = JSON.parse(init.body); return json({ name: id }); }
    if (m === 'DELETE') { delete parent[last]; return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
async function check(body, ip = '203.0.113.7') {
  const res = await worker.fetch(new Request('https://w.test/mass-report-check', { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' });
  return { status: res.status, body: await res.json() };
}
const rep = (id, by, about = 5555, ago = 60000, extra = {}) => ({ [id]: { id, reportedNumber: about, reportedName: 'Target', reporterNumber: by, time: Date.now() - ago, status: 'open', ...extra } });
const flags = () => Object.values(db.spam_flags || {});
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r;

console.log('threshold');
reset({ ...rep('a', 1), ...rep('b', 2) }); r = await check({ reportedNumber: 5555 });
ok(r.body.flagged === false && flags().length === 0, 'two different reporters: no flag');
reset({ ...rep('a', 1), ...rep('b', 2), ...rep('c', 3) }); r = await check({ reportedNumber: 5555 });
ok(r.body.flagged === true && flags().length === 1, 'three different reporters: flagged');
const f = flags()[0] || {};
ok(f.number === 5555 && f.type === 'mass_reported' && f.reportCount === 3 && f.resolved === false && f.name === 'Target' && typeof f.at === 'number', 'the flag has the same shape the admin Spam tab already reads');
reset({ ...rep('a', 1), ...rep('b', 1), ...rep('c', 1), ...rep('d', 2) }); r = await check({ reportedNumber: 5555 });
ok(r.body.flagged === false, 'one person reporting several times is counted once');
reset({ ...rep('a', 1, 5555, 7200000), ...rep('b', 2, 5555, 7200000), ...rep('c', 3, 5555, 7200000) }); r = await check({ reportedNumber: 5555 });
ok(r.body.flagged === false, 'reports older than an hour do not count');
reset({ ...rep('a', 1, 5555), ...rep('b', 2, 5555), ...rep('c', 3, 6666) }); r = await check({ reportedNumber: 5555 });
ok(r.body.flagged === false, 'reports about someone else do not count');
reset({ a: { reportedNumber: 5555, reporterNumber: 1, time: Date.now() - 1000 }, b: { reportedNumber: 5555, reporterNumber: 2, time: Date.now() - 1000 }, c: { reportedNumber: '5555', reporterNumber: 3, time: Date.now() - 1000 } });
r = await check({ reportedNumber: 5555 }); ok(r.body.flagged === true, 'a number stored as text still matches');

console.log('no duplicate flags');
reset({ ...rep('a', 1), ...rep('b', 2), ...rep('c', 3) }); await check({ reportedNumber: 5555 }); r = await check({ reportedNumber: 5555 });
ok(r.body.flagged === false && flags().length === 1, 'asking again does not add a second flag');
reset({ ...rep('a', 1), ...rep('b', 2), ...rep('c', 3) }, { x: { number: 5555, type: 'mass_reported', resolved: true, at: Date.now() - 1000 } }); r = await check({ reportedNumber: 5555 });
ok(r.body.flagged === true, 'a flag an admin already resolved does not block a new one');

console.log('a caller cannot make things up');
reset({ ...rep('a', 1) }); r = await check({ reportedNumber: 5555, reportCount: 99, reporters: [1, 2, 3] }); ok(r.body.flagged === false && flags().length === 0, 'counts sent by the caller are ignored');
ok(Object.keys(r.body).join() === 'flagged', 'the reply holds only yes/no');
r = await check({}); ok(r.status === 400, 'a missing number is refused');
r = await check({ reportedNumber: 'x' }); ok(r.status === 400, 'a non-number is refused');
r = await check({ reportedNumber: -3 }); ok(r.status === 400, 'a negative number is refused');

console.log('limits');
reset(); const st = []; for (let i = 0; i < 32; i++) st.push((await check({ reportedNumber: 5555 }, '192.0.2.77')).status);
ok(st.slice(0, 30).every(s => s === 200) && st[30] === 429, 'limited to 30 checks per hour per IP');
r = await check({ reportedNumber: 5555 }, '192.0.2.78'); ok(r.status === 200, 'a different IP is not affected');
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
