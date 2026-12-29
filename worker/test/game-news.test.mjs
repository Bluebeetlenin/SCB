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
const db = {};
let version = '1.0';
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    if (!u.pathname.startsWith('/game_news')) return json(null);
    const key = u.pathname.slice('/game_news'.length).replace(/^\/|\.json$|^\.json$/g, '');
    if (init.method === 'PATCH') { Object.assign(db, JSON.parse(init.body)); return json({}); }
    return json(key ? db[key] || null : db);
  }
  asked.push(String(url));
  if (down) return json({}, 500);
  if (u.hostname === 'itunes.apple.com') return json({ results: [
    { trackId: 553834731, version, releaseNotes: 'A new world of levels', currentVersionReleaseDate: '2026-12-01T00:00:00Z', trackViewUrl: 'https://apps.apple.com/a', artworkUrl512: 'https://is1.mzstatic.com/a.png' },
    { trackId: 406889139, version: '3', releaseNotes: 'Bug fixes and performance improvements.', currentVersionReleaseDate: '2026-12-01T00:00:00Z', trackViewUrl: 'https://apps.apple.com/c' }] });
  if (u.hostname.includes('playstation')) return new Response('<rss><item><title><![CDATA[Sale &amp; more]]></title><link>https://blog.playstation.com/p</link><pubDate>Tue, 01 Dec 2026 10:00:00 +0000</pubDate><description>&lt;p&gt;Hi&lt;/p&gt;</description></item></rss>');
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
down = false; asked.length = 0;
const run = () => worker.scheduled({}, env);
const warn = console.warn; console.warn = () => {};
await run(); await run(); await run();
ok(db['candy-crush'].items[0].title === 'Candy Crush Saga 1.0', 'a scheduled run stores app updates');
ok(db['coin-master'].items.length === 0, 'notes that only say bug fixes are skipped');
ok(db.playstation.items[0].title === 'Sale & more' && db.playstation.items[0].text === 'Hi', 'feeds are stored as plain text');
version = '2.0'; await run();
ok(db['candy-crush'].items.length === 2, 'a new version is added and the old one kept');
down = true; const before = db['candy-crush'].items.length; await run();
ok(db['candy-crush'].items.length === before, 'a source that is down keeps what was stored');
r = await get('/gamenews?apps=candy-crush,__proto__,nope');
ok(r.s === 200 && r.d.items.length === before && r.d.items[0].app === 'candy-crush', 'stored updates are served, unknown keys ignored');
r = await get('/gamesearch?q=candy');
ok(r.s === 200 && r.d.games[0].id === 'candy-crush', 'our own games are found while Steam is down');
console.warn = warn;
if (failed) process.exit(1); console.log('all passed');
