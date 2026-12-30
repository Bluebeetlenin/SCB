// Offline: api/appstore.js asks Apple only for app numbers and passes back only what a post shows.
const route = require('../../api/appstore.js');
let failed = 0, asked = [];
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const call = async (query, method = 'GET') => {
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, status: s => { out.status = s; return res; }, json: b => { out.body = b; return res; } };
  await route({ method, query }, res);
  return out;
};
(async () => {
  global.fetch = async url => { asked.push(url); return new Response(JSON.stringify({ results: [{ trackId: 5, version: '2', description: 'long', sellerName: 'x', screenshotUrls: [1, 2, 3, 4, 5, 6, 7, 8] }] })); };
  let r = await call({ ids: '5,6' });
  ok(r.status === 200 && asked[0] === 'https://itunes.apple.com/lookup?country=us&id=5,6', 'the numbers are looked up');
  ok(r.body.results[0].version === '2' && !('description' in r.body.results[0]) && !('sellerName' in r.body.results[0]) && r.body.results[0].screenshotUrls.length === 6, 'only the fields a post shows come back');
  for (const ids of [undefined, '', 'a', '1&term=x', '1,2,3,4,5,6,7,8,9,10,11']) ok((await call({ ids })).status === 400, 'refused: ' + ids);
  ok((await call({ ids: '5' }, 'POST')).status === 400 && asked.length === 1, 'nothing else reaches Apple');
  global.fetch = async () => new Response('no', { status: 403 });
  r = await call({ ids: '5' });
  ok(r.status === 502 && !r.headers['Cache-Control'], 'a refusal from Apple is an error and is not cached');
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
