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
ok(r.d.items.length === 1 && r.d.items[0].text === 'Big\nfix done', 'text is plain and unsafe links are dropped: ' + JSON.stringify(r.d.items.map(i => i.text)));
down = true;
ok((await get('/gamenews?apps=730')).s === 502, 'Steam being down is reported');
// ---- games that are not on Steam: the timer saves them, the app reads them back
down = false;
const saved = {}; const steamFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const res = b => new Response(typeof b === 'string' ? b : JSON.stringify(b));
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const k = u.pathname.replace(/^\/|\.json$/g, '');
    if (init.method === 'PATCH' && k.endsWith('/_info')) { saved[k] = { ...saved[k], ...JSON.parse(init.body) }; return res(null); }
    if (init.method === 'PATCH') { for (const [id, v] of Object.entries(JSON.parse(init.body))) saved[k + '/' + id] = v; return res(null); }
    if (init.method === 'PUT') { saved[k] = JSON.parse(init.body); return res(null); }
    return res(saved[k] || null);
  }
  if (u.pathname === '/api/appstore') return res({ results: u.searchParams.get('ids').split(',').map(id => ({ trackId: Number(id), version: '2.0', trackViewUrl: 'https://apps.apple.com/a', currentVersionReleaseDate: '2026-12-01T00:00:00Z', releaseNotes: 'New <b>levels</b>', artworkUrl100: 'javascript:1', screenshotUrls: ['https://img.test/s1.jpg', 'javascript:2'], averageUserRating: 4.66, userRatingCount: 1200000, genres: ['Games', 'Puzzle'], fileSizeBytes: '104857600' })) });
  if (u.hostname.endsWith('leagueoflegends.com') || u.hostname === 'playvalorant.com') return res('<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({ props: { pageProps: { page: { blades: [{ type: 'articleCardGrid', items: [{ title: 'Patch 1', publishedAt: '2026-12-02T00:00:00Z', action: { payload: { url: '/en-us/news/p1' } }, description: { body: 'Notes' }, media: { url: 'https://img.test/a.jpg' } }] }] } } } }) + '</script>');
  if (u.hostname === 'fortnite-api.com') return res({ data: { date: '2026-12-03T00:00:00Z', motds: [{ title: 'New', body: 'Stuff', tileImage: 'https://img.test/f.jpg' }] } });
  const asIds = () => u.searchParams.get('universeIds').split(',').map(Number);
  if (u.pathname.includes('virtual-events')) return res({ data: [{ displayTitle: 'OLD NEWS', createdUtc: '2024-01-01T00:00:00Z' }, { displayTitle: 'DRAGON UPDATE', createdUtc: '2026-12-05T00:00:00Z', displayDescription: 'Coming soon.\n\n- New map'.replace('- ', '<li>'), thumbnails: [{ mediaId: 9 }] }] });
  if (u.pathname === '/v1/assets') return res({ data: [{ targetId: 9, imageUrl: 'https://tr.rbxcdn.com/e.png' }] });
  if (u.hostname === 'apis.roblox.com') return res({ games: [
    { universeId: 994732206, name: 'Blox Fruits', contentMaturity: 'mild' },
    { universeId: 5, name: '[\u{1F381} SALE] New \u{1F332} Hit', contentMaturity: 'mild' },
    { universeId: 6, name: 'Adults', contentMaturity: 'restricted' },
    { universeId: 7, name: 'Advert', isSponsored: true }] });
  if (u.hostname === 'games.roblox.com') return res({ data: asIds().map(id => ({ id, name: 'Blox', rootPlaceId: 1, updated: '2026-12-04T00:00:00Z', description: 'Event\nmore', playing: 1500, visits: 2e9, genre_l1: 'RPG' })) });
  if (u.hostname === 'thumbnails.roblox.com') return res({ data: asIds().map(id => ({ universeId: id, thumbnails: [{ imageUrl: 'https://tr.rbxcdn.com/a.png' }, { imageUrl: 'https://tr.rbxcdn.com/b.png' }] })) });
  if (/playstation|xbox|wowhead|hytale/.test(u.hostname)) return res('<rss><channel><item>\n<title><![CDATA[Big &amp; new]]></title><link>https://blog.test/1</link><pubDate>Mon, 28 Dec 2026 17:00:00 +0000</pubDate><description><![CDATA[<p>Hello</p>&#39;]]></description><content:encoded><![CDATA[<img alt="" src="https://img.test/feed.jpg">]]></content:encoded></item></channel></rss>');
  if (u.hostname === 'www.mariowiki.com') return res(u.pathname === '/index.php' && u.search.endsWith('action=raw') ? "==Versions==\n===Ver. 1.0.0===\nAn update was released on May 1, 2026.\n*Old\n===Ver. 1.1.0===\nAn update was released on June 2, [[2026]].\n*Fixed [[Item Box|item box]]es.<ref>x</ref>\n**Note: hidden\n==References==\n*not this" : '');
  return steamFetch(url, init);
};
for (let run = 0; run < 28; run++) await worker.scheduled({ scheduledTime: run * 60 * 1000 }, env);
const top = saved['game_news/_top'];
ok(top && top.games.map(g => g.id + '|' + g.name).join() === 'blox-fruits|Blox Fruits (Roblox),rbx-5|New Hit (Roblox)', 'the top list keeps known ids, cleans names, leaves out adult and paid entries: ' + JSON.stringify(top && top.games));
const count = Object.keys(saved).filter(k => k !== 'game_news/_top').length;
ok(count === 66 && saved['game_news/blox-fruits'] && !saved['game_news/brookhaven'], 'every other game is covered, and only the Roblox games in the top list: ' + count);
ok(['mario-kart-world', 'donkey-kong-bananza', 'hytale'].every(k => !saved['game_news/' + k] || saved['game_news/' + k].items[0].image), 'a source without pictures still gets one');
const hit = saved['game_news/rbx-5'].items[0];
const news = saved['game_news/rbx-5'].items[1];
ok(news && news.title === 'DRAGON UPDATE' && news.text === 'Coming soon.\n• New map' && news.image === 'https://tr.rbxcdn.com/e.png', 'and the developer\'s update announcements: ' + JSON.stringify(news));
ok(hit.image === 'https://tr.rbxcdn.com/a.png' && hit.images.join() === 'https://tr.rbxcdn.com/b.png' && hit.facts === '2K playing · 2.0B visits · RPG' && hit.text === 'Event\nmore', 'Roblox games carry pictures and numbers: ' + JSON.stringify(hit));
const candy = saved['game_news/candy-crush'].items[0];
ok(candy.images.join() === 'https://img.test/s1.jpg' && candy.facts === '★ 4.7 (1.2M ratings) · Puzzle · 100 MB', 'App Store games carry screenshots and numbers: ' + JSON.stringify(candy));
const kart = saved['game_news/mario-kart-world'].items;
ok(kart[0].title === 'Ver. 1.1.0' && kart[0].text === '• Fixed item boxes.' && kart[0].credit === 'Super Mario Wiki' && kart.length === 2, 'wiki versions are newest first, plain and credited: ' + JSON.stringify(kart[0]));
ok(saved['game_news/candy-crush'].items[0].text === 'New levels' && saved['game_news/candy-crush'].items[0].image === '', 'stored text is plain and a bad picture address is dropped');
ok(saved['game_news/league-of-legends'].items[0].url === 'https://www.leagueoflegends.com/en-us/news/p1', 'patch links are made whole');
ok(saved['game_news/xbox'].items[0].title === 'Big & new' && saved['game_news/xbox'].items[0].text === "Hello\n'" && saved['game_news/xbox'].items[0].image === 'https://img.test/feed.jpg', 'feeds are read, with their picture');
r = await get('/gamenews?apps=570,fortnite,nope');
ok(r.s === 200 && r.d.items.some(i => i.app === 'fortnite') && r.d.items.some(i => i.app === 570) && !r.d.items.some(i => i.app === 'nope'), 'saved and Steam news come back together');
r = await get('/gametop');
ok(r.s === 200 && r.d.games.length === 2 && r.d.games[1].id === 'rbx-5', 'the app can read the top list');
ok((await get('/gamenews?apps=rbx-5')).d.items.length === 3, 'and follow a game from it');
r = await get('/gamesearch?q=fort');
ok(r.d.games[0].id === 'fortnite', 'search finds games that are not on Steam');
// ---- small pictures beside a game's name
const beforeIcons = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.pathname === '/api/appstore') return new Response(JSON.stringify({ results: u.searchParams.get('ids').split(',').map(Number).map(trackId => ({ trackId, artworkUrl100: 'https://is1-ssl.mzstatic.com/' + trackId + '.jpg' })) }));
  if (u.pathname === '/v1/games/icons') return new Response(JSON.stringify({ data: u.searchParams.get('universeIds').split(',').map(Number).map(targetId => ({ targetId, imageUrl: 'https://tr.rbxcdn.com/' + targetId + '.png' })) }));
  return beforeIcons(url, init);
};
r = await get('/gameicons?ids=chess-com,fortnite,rbx-5,adopt-me,hytale,valorant,570,../x');
ok(r.s === 200 && /mzstatic/.test(r.d.icons['chess-com']) && /1261357853/.test(r.d.icons.fortnite), 'App Store games get their app picture');
ok(r.d.icons['rbx-5'].endsWith('/5.png') && r.d.icons['adopt-me'].endsWith('/383310974.png'), 'Roblox games get their own picture');
ok(r.d.icons.hytale.startsWith('https://hytale.com/') && Object.keys(r.d.icons).length === 5, 'a game with no picture, or a bad name, is left out');
globalThis.fetch = beforeIcons;
// ---- long articles: no HTML left in the text, and an unchanged article is not cleaned again
{
  const usual = globalThis.fetch, long = 'https://img.test/x.jpg?' + 'w=1 '.repeat(900);
  let article = '<p>First&nbsp;line</p><img class="a" src="https://img.test/big.jpg" srcset="' + long + '"><svg viewBox="0 0 1 1"><path d="' + 'M8 1 '.repeat(90) + '"/></svg><p>Second line</p>';
  globalThis.fetch = async (url, init) => /blog\.playstation/.test(String(url)) ? new Response('<rss><item><title>Long</title><link>https://blog.test/long</link><description>Short</description><content:encoded><![CDATA[' + article + ']]></content:encoded></item></rss>') : usual(url, init);
  const turn = async () => { await worker.scheduled({ scheduledTime: 3 * 60 * 1000 }, env); return saved['game_news/playstation'].items[0]; };
  let item = await turn();
  ok(item.text === 'First line\nSecond line' && item.image === 'https://img.test/big.jpg', 'long image tags and drawings leave nothing in the text: ' + JSON.stringify(item.text.slice(0, 80)));
  item.text = 'kept from before'; item = await turn();
  ok(item.text === 'kept from before' && item.image === 'https://img.test/big.jpg' && item.title === 'Long', 'an unchanged article is reused');
  article += '<p>Edited</p>'; item = await turn();
  ok(item.text.endsWith('Edited'), 'an edited article is cleaned again');
  globalThis.fetch = usual;
}
// ---- IGDB: asked only when its keys are set, one request for every game
let body = '';
const before = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.hostname === 'id.twitch.tv') return new Response(JSON.stringify({ access_token: 'igdb-tok', expires_in: 5000000 }));
  if (u.hostname === 'api.igdb.com') { body = init.body; return new Response(JSON.stringify([
    { name: 'Wordle', summary: 'Five letters', url: 'https://www.igdb.com/games/wordle' },
    { name: 'Valorant', total_rating_count: 1, summary: 'A copy', url: 'https://www.igdb.com/games/copy' },
    { name: 'Valorant', total_rating_count: 90, total_rating: 80.4, summary: 'A <b>shooter</b>', url: 'https://www.igdb.com/games/valorant', first_release_date: 1591056000,
      genres: [{ name: 'Shooter' }], platforms: [{ abbreviation: 'PC' }], cover: { image_id: 'co1' }, screenshots: [{ image_id: 'sc1' }, { image_id: '../x' }] }])); }
  return before(url, init);
};
const keyed = { ...env, IGDB_CLIENT_ID: 'id', IGDB_CLIENT_SECRET: 'sec' };
let bodies = '';
for (let run = 0; run < 40; run++) { body = ''; await worker.scheduled({ scheduledTime: run * 60 * 1000 }, keyed); bodies += body; }
body = bodies;
ok((bodies.match(/fields name,summary/g) || []).length >= 2, 'the details are asked for in two halves');
const info = (saved['game_news/_info'] || {}).valorant || {};
ok(body.includes('"Valorant"') && !body.includes('"Xbox"') && !body.includes('(Roblox)'), 'IGDB is asked for games only, by name');
ok(info.text === 'A shooter' && info.url.endsWith('/valorant') && info.released === 1591056000000 && info.facts === 'IGDB 80/100 · Shooter · PC', 'the most rated match is kept: ' + JSON.stringify(info));
ok(info.image.endsWith('/t_screenshot_big/sc1.jpg') && info.images.join().endsWith('/t_cover_big/co1.jpg') && info.images.length === 1, 'pictures are built from checked ids');
const all = saved['game_news/_info'] || {};
ok(body.includes('"Wordle"') && Object.values(all).some(i => i.text === 'Five letters'), 'a game IGDB spells differently is found by its IGDB name');
r = await get('/gamenews?apps=valorant');
ok(r.d.items.some(i => i.info && i.app === 'valorant') && r.d.items.some(i => !i.info), 'the details come with the news');
r = await (await worker.fetch(new Request('https://w.test/gameicons?ids=valorant,league-of-legends', { headers: { Origin: 'https://socloudybro.vercel.app' } }), keyed)).json();
ok(r.icons.valorant.endsWith('/t_thumb/co1.jpg') && !r.icons['league-of-legends'], 'a game no store pictures gets its IGDB cover, cut square');
globalThis.fetch = before;
const kept = JSON.stringify(saved);
globalThis.fetch = async (url, init) => new URL(url).hostname.includes('googleapis') || String(url).includes('firebasedatabase') ? steamFetch(url, init) : new Response('', { status: 500 });
await worker.scheduled({ scheduledTime: 0 }, env);
ok(JSON.stringify(saved) === kept, 'a failing source keeps the older news');
if (failed) process.exit(1); console.log('all passed');
