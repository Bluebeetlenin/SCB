// CORS origins, /giphy rate limit, /deploy key check. Run: node worker/test/hardening.test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'scb-worker-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(join(here, '..', 'worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const acao = async (origin) => (await worker.fetch(new Request('https://w.example/health', { headers: { Origin: origin } }), {})).headers.get('Access-Control-Allow-Origin');
const PROD = 'https://socloudybro.vercel.app';
ok(await acao(PROD) === PROD, 'production allowed');
for (const o of ['https://socloudybro-git-claude-x-syntax-group.vercel.app', 'https://socloudybro-abc123-syntax-group.vercel.app'])
  ok(await acao(o) === o, 'own preview allowed: ' + o);
for (const o of ['https://evil-socloudybro.vercel.app', 'https://socloudybro-x.vercel.app', 'https://socloudybro-x-other-team.vercel.app', 'https://socloudybro-x-syntax-group.vercel.app.evil.com', 'http://socloudybro-x-syntax-group.vercel.app'])
  ok(await acao(o) === PROD, 'foreign origin gets production header only: ' + o);
// /deploy key
const dep = (key, env) => worker.fetch(new Request('https://w.example/deploy', { method: 'POST', headers: key ? { 'X-Deploy-Key': key } : {}, body: '{}' }), { SERVICE_ACCOUNT_JSON: '{}', FIREBASE_PROJECT_ID: 'p', ...env });
ok((await dep('wrong', { Claude_RemoteAccessKey: 'right' })).status === 401, 'wrong key refused');
ok((await dep('', { Claude_RemoteAccessKey: 'right' })).status === 401, 'missing key refused');
ok((await dep('x', {})).status === 401, 'no secret configured refuses');
ok((await dep('right', { Claude_RemoteAccessKey: 'right' })).status !== 401, 'right key passes the key check');
ok((await dep('new', { DEPLOY_KEY: 'new', Claude_RemoteAccessKey: 'old' })).status !== 401, 'DEPLOY_KEY is preferred');
ok((await dep('old', { DEPLOY_KEY: 'new', Claude_RemoteAccessKey: 'old' })).status === 401, 'old key refused once DEPLOY_KEY is set');
const src = readFileSync(join(here, '..', 'worker.js'), 'utf8');
ok(/takeSlot\(env, 'giphy_ip'/.test(src), '/giphy calls the rate limiter');
console.log(failed ? 'FAILED' : 'ok'); process.exit(failed ? 1 : 0);
