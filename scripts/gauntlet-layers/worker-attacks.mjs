// Bad input to every Worker route, offline: no route may crash or give back secrets or internals.
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../worker/worker.js'), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'scb-attack-')); writeFileSync(join(dir, 'worker.mjs'), src);
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const ENV = { SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 't@t.iam.gserviceaccount.com', private_key: pem }), FIREBASE_PROJECT_ID: 'p' };
globalThis.fetch = async url => new Response(new URL(url).hostname === 'oauth2.googleapis.com' ? '{"access_token":"tok"}' : 'null', { headers: { ETag: 'e0' } });
console.error = () => {}; console.warn = () => {}; const say = console.log; console.log = () => {};
const routes = [...new Set([...src.matchAll(/path === '(\/[^']+)' && req\.method === '(GET|POST)'/g)].map(m => m[2] + ' ' + m[1]))];
const bodies = ['', 'not json', 'null', '[]', '"x"', '{"number":{"a":1},"password":[1],"email":5,"token":true}', '{"number":-1,"idToken":"a.b.c","deviceId":"../../x"}', '{"__proto__":{"admin":true},"constructor":{"prototype":{}}}', JSON.stringify({ number: '9'.repeat(100000), password: 'x'.repeat(100000) })];
let failed = 0, n = 0;
for (const route of routes) {
  const [method, path] = route.split(' '); const bad = new Set();
  for (const [i, body] of (method === 'GET' ? ['?q=' + '%00'.repeat(50), '?limit=1e99&endpoint=../x', ''] : bodies).entries()) {
    const url = 'https://w.test' + path + (method === 'GET' ? body : '');
    try {
      const r = await worker.fetch(new Request(url, { method, headers: { Origin: 'https://evil.example', 'CF-Connecting-IP': '10.0.' + (n >> 8) + '.' + (n++ & 255) }, body: method === 'GET' ? undefined : body }), ENV);
      const text = await r.text();
      if (r.status === 500 && !/not configured/i.test(text)) bad.add('500 for input ' + i);
      if (/PRIVATE KEY|\n\s+at [\w.<>]+ \(|"access_token"/.test(text)) bad.add('internals in the reply for input ' + i);
      if (r.headers.get('Access-Control-Allow-Origin') === 'https://evil.example') bad.add('allows any origin');
    } catch (e) { bad.add('crashed on input ' + i + ': ' + e.message); }
  }
  if (bad.size) failed++;
  say((bad.size ? 'FAIL ' : 'PASS ') + route + (bad.size ? '  ' + [...bad].slice(0, 3).join(' | ') : ''));
}
if (!routes.length) { failed = 1; say('FAIL no routes found in worker.js'); }
say(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
