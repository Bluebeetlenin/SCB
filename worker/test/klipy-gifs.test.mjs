// GIF search answered by Klipy, in the shape the app reads. Run: node worker/test/klipy-gifs.test.mjs
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'scb-worker-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(join(here, '..', 'worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const calls = []; let reply;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 't@t.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const json = (b, headers) => new Response(JSON.stringify(b), { headers });
globalThis.fetch = async u => {
  const url = String(u);
  if (url.includes('oauth2.googleapis.com')) return json({ access_token: 'tok' });
  if (url.includes('firebasedatabase.app')) return json(null, { ETag: 'e0' }); // the visitor limit
  calls.push(url); return reply();
};
const get = (path, env) => worker.fetch(new Request('https://w.example' + path), { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p', ...env });
reply = () => new Response(JSON.stringify({ results: [{ media_formats: { gif: { url: 'https://static.klipy.com/full.gif' }, tinygif: { url: 'https://static.klipy.com/tiny.gif' } } }, { media_formats: {} }] }));
let r = await get('/giphy?endpoint=search&q=cat&limit=12', { GIF_SCB: 'SECRETKEY' }), j = await r.json();
ok(r.status === 200 && j.provider === 'klipy' && j.data.length === 1, 'answers from Klipy, skipping empty items');
ok(j.data[0].images.fixed_height_small.url.endsWith('tiny.gif') && j.data[0].images.original.url.endsWith('full.gif'), 'preview and full links are where the app looks');
ok(calls[0].startsWith('https://api.klipy.com/v2/search?') && calls[0].includes('q=cat') && calls[0].includes('contentfilter=high'), 'searches with the strict filter');
ok(!JSON.stringify(j).includes('SECRETKEY'), 'the key is never sent back');
await get('/giphy?endpoint=trending', { KLIPY_KEY: 'k' });
ok(calls.at(-1).startsWith('https://api.klipy.com/v2/featured?'), 'trending uses the featured list');
reply = () => new Response('nope', { status: 401 });
r = await get('/giphy', { GIF_SCB: 'bad' }); j = await r.json();
ok(r.status === 502 && j.error === 'Klipy error', 'a refused key gives a plain error');
r = await get('/giphy', {});
ok(r.status === 500, 'says when no GIF key is set');
console.log(failed ? 'FAILED' : 'ok'); process.exit(failed ? 1 : 0);
