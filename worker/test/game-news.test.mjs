// Game news: only numbers reach Steam, text comes back plain, a dead Steam says so.
// Run: node worker/test/game-news.test.mjs
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import './lib/etag.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'scb-worker-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(join(here, '..', 'worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 't@t.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const asked = [];
let down = false;
globalThis.fetch = async url => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname.endsWith('firebasedatabase.app')) return json(null);
  asked.push(String(url));
  if (down) return json({}, 500);
  if (u.hostname === 'store.steampowered.com') return json({ items: [{ type: 'app', id: 570, name: 'Dota 2' }, { type: 'sub', id: 9, name: 'Pack' }] });
  return json({ appnews: { newsitems: [
    { title: 'Patch', url: 'https://store.steampowered.com/news/1', date: 1718000000, contents: '[h1]Big[/h1] <b>fix</b> {STEAM_CLAN_IMAGE}/a.png [img]x.png[/img] done' },
    { title: 'Bad link', url: 'javascript:alert(1)', date: 1718000000, contents: '' }] } });
};
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' };
const get = async p => { const r = await worker.fetch(new Request('https://w.test' + p, { headers: { Origin: 'https://socloudybro.vercel.app' } }), env); return { s: r.status, d: await r.json() }; };
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r = await get('/gamesearch?q=dota');
ok(r.s === 200 && r.d.games.length === 1 && r.d.games[0].id === 570, 'search returns games only');
r = await get('/gamenews?apps=570,abc,../x,570');
ok(r.s === 200 && asked.filter(u => u.includes('GetNewsForApp')).length === 1, 'only whole numbers reach Steam, once each');
ok(r.d.items.length === 1 && r.d.items[0].text === 'Big fix done', 'text is plain and unsafe links are dropped: ' + JSON.stringify(r.d.items.map(i => i.text)));
down = true;
ok((await get('/gamenews?apps=730')).s === 502, 'Steam being down is reported');
if (failed) process.exit(1); console.log('all passed');
