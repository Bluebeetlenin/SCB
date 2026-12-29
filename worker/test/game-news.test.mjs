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
// ---- games that are not on Steam: the timer saves them, the app reads them back
down = false;
const saved = {}; const steamFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const res = b => new Response(typeof b === 'string' ? b : JSON.stringify(b));
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const k = u.pathname.replace(/^\/|\.json$/g, '');
    if (init.method === 'PATCH') { for (const [id, v] of Object.entries(JSON.parse(init.body))) saved[k + '/' + id] = v; return res(null); }
    return res(saved[k] || null);
  }
  if (u.hostname === 'itunes.apple.com') return res({ results: u.searchParams.get('id').split(',').map(id => ({ trackId: Number(id), version: '2.0', trackViewUrl: 'https://apps.apple.com/a', currentVersionReleaseDate: '2026-12-01T00:00:00Z', releaseNotes: 'New <b>levels</b>', artworkUrl100: 'javascript:1' })) });
  if (u.hostname.endsWith('leagueoflegends.com') || u.hostname === 'playvalorant.com') return res('<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({ props: { pageProps: { page: { blades: [{ type: 'articleCardGrid', items: [{ title: 'Patch 1', publishedAt: '2026-12-02T00:00:00Z', action: { payload: { url: '/en-us/news/p1' } }, description: { body: 'Notes' }, media: { url: 'https://img.test/a.jpg' } }] }] } } } }) + '</script>');
  if (u.hostname === 'fortnite-api.com') return res({ data: { date: '2026-12-03T00:00:00Z', motds: [{ title: 'New', body: 'Stuff', tileImage: 'https://img.test/f.jpg' }] } });
  if (u.hostname === 'games.roblox.com') return res({ data: [{ name: 'Blox', rootPlaceId: 1, updated: '2026-12-04T00:00:00Z', description: 'Event\nmore' }] });
  if (u.hostname === 'thumbnails.roblox.com') return res({ data: [{ imageUrl: 'https://tr.rbxcdn.com/x.png' }] });
  if (/playstation|xbox|wowhead|hytale/.test(u.hostname)) return res('<rss><channel><item>\n<title><![CDATA[Big &amp; new]]></title><link>https://blog.test/1</link><pubDate>Mon, 28 Dec 2026 17:00:00 +0000</pubDate><description><![CDATA[<p>Hello</p>&#39;]]></description><content:encoded><![CDATA[<img alt="" src="https://img.test/feed.jpg">]]></content:encoded></item></channel></rss>');
  if (u.hostname === 'www.mariowiki.com') return res(u.pathname === '/index.php' && u.search.endsWith('action=raw') ? "==Versions==\n===Ver. 1.0.0===\nAn update was released on May 1, 2026.\n*Old\n===Ver. 1.1.0===\nAn update was released on June 2, [[2026]].\n*Fixed [[Item Box|item box]]es.<ref>x</ref>\n**Note: hidden\n==References==\n*not this" : '');
  return steamFetch(url, init);
};
for (let run = 0; run < 28; run++) await worker.scheduled({ scheduledTime: run * 60 * 1000 }, env);
ok(Object.keys(saved).length === 100, 'twenty eight runs cover all hundred games: ' + Object.keys(saved).length);
const kart = saved['game_news/mario-kart-world'].items;
ok(kart[0].title === 'Ver. 1.1.0' && kart[0].text === 'Fixed item boxes.' && kart[0].credit === 'Super Mario Wiki' && kart.length === 2, 'wiki versions are newest first, plain and credited: ' + JSON.stringify(kart[0]));
ok(saved['game_news/candy-crush'].items[0].text === 'New levels' && saved['game_news/candy-crush'].items[0].image === '', 'stored text is plain and a bad picture address is dropped');
ok(saved['game_news/league-of-legends'].items[0].url === 'https://www.leagueoflegends.com/en-us/news/p1', 'patch links are made whole');
ok(saved['game_news/xbox'].items[0].title === 'Big & new' && saved['game_news/xbox'].items[0].text === "Hello '" && saved['game_news/xbox'].items[0].image === 'https://img.test/feed.jpg', 'feeds are read, with their picture');
r = await get('/gamenews?apps=570,fortnite,nope');
ok(r.s === 200 && r.d.items.some(i => i.app === 'fortnite') && r.d.items.some(i => i.app === 570) && !r.d.items.some(i => i.app === 'nope'), 'saved and Steam news come back together');
r = await get('/gamesearch?q=fort');
ok(r.d.games[0].id === 'fortnite', 'search finds games that are not on Steam');
const kept = JSON.stringify(saved);
globalThis.fetch = async (url, init) => new URL(url).hostname.includes('googleapis') || String(url).includes('firebasedatabase') ? steamFetch(url, init) : new Response('', { status: 500 });
await worker.scheduled({ scheduledTime: 0 }, env);
ok(JSON.stringify(saved) === kept, 'a failing source keeps the older news');
if (failed) process.exit(1); console.log('all passed');
