// Layer 21: every game news source, read for real with the Worker's own code, then what the live server holds.
// Read-only. Run: NODE_USE_ENV_PROXY=1 node scripts/gauntlet-layers/game-sources.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const file = join(mkdtempSync(join(tmpdir(), 'scb-games-')), 'worker.mjs');
writeFileSync(file, readFileSync(join(here, '..', '..', 'worker', 'worker.js'), 'utf8') +
  '\nexport { GAME_SOURCES, gameUnits, appleItems, robloxItems, robloxTop, sourceItems, httpsUrl };\n');
const w = await import(pathToFileURL(file).href);
let failed = 0;
const refusedHere = [], checked = {}; // sources that refuse this computer, and when the live server last read each one
const fail = m => { console.log('  FAIL ' + m); failed++; };
const check = (g, items) => {
  const good = items.filter(n => n.title && w.httpsUrl(n.url));
  if (!good.length) return fail(g.id + ': no usable news');
  if (good.some(n => !Number(n.time))) console.log('  WARN ' + g.id + ': news without a date');
  if (!g.picture && !good.some(n => w.httpsUrl(n.image))) fail(g.id + ': no picture');
};
let top = [];
try { top = (await w.robloxTop(Date.now())).games; console.log('  Roblox top list: ' + top.length); }
catch (e) { fail('Roblox top list: ' + e.message); }
for (const unit of w.gameUnits(top)) {
  const g = unit[0];
  try {
    if (g.apple) for (const [game, items] of await w.appleItems(unit)) check(game, items);
    else if (g.roblox) for (const [game, items] of await w.robloxItems(unit)) check(game, items);
    else check(g, await w.sourceItems(g, Date.now()));
  } catch (e) { if (/^source 403$/.test(e.message)) refusedHere.push(...unit.map(x => x.id)); else fail(unit.map(x => x.id).join(',') + ': ' + e.message); }
  await new Promise(r => setTimeout(r, g.roblox ? 2000 : g.wiki ? 1100 : 200)); // be gentle: Roblox refuses bursts
}
console.log('  sources read: ' + w.GAME_SOURCES.length);
const ids = w.GAME_SOURCES.filter(g => !g.roblox).map(g => g.id).concat(top.map(t => t.id)), have = new Set(), full = new Set(), detailed = new Set();
try {
  for (let i = 0; i < ids.length; i += 10) {
    const r = await fetch('https://socloudybro-firebase-rules.steveemil7.workers.dev/gamenews?apps=' + ids.slice(i, i + 10).join(','),
      { headers: { Origin: 'https://socloudybro.vercel.app' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('status ' + r.status);
    const d = await r.json(); Object.assign(checked, d.checked);
    for (const n of d.items) { have.add(n.app); if (n.facts) full.add(n.app); if (n.info) detailed.add(n.app); }
  }
  const missing = ids.filter(i => !have.has(i));
  if (missing.length) console.log('  WARN live server has no news for ' + missing.length + ': ' + missing.join(', '));
  console.log('  live server has news for ' + have.size + ' of ' + ids.length);
  // A source can answer this machine and refuse the server. Old entries stay, so news alone proves
  // nothing: App Store entries must carry what the current Worker writes.
  if (!detailed.size) fail('live server holds no IGDB details for any game');
  console.log('  live server has IGDB details for ' + detailed.size);
  const stale = w.GAME_SOURCES.filter(g => g.apple && !full.has(g.id)).map(g => g.id);
  if (stale.length) fail('live server holds no current App Store entry for ' + stale.length + ': ' + stale.slice(0, 8).join(', '));
} catch (e) { fail('live server: ' + e.message); }
// Refused here is fine as long as the live server still gets in. Its timer reads every source within the hour.
for (const id of refusedHere) {
  const age = checked[id] ? Math.round((Date.now() - checked[id]) / 60000) : null;
  if (age !== null && age <= 180) console.log('  WARN ' + id + ': refuses this computer, but the live server read it ' + age + ' min ago');
  else fail(id + ': refuses this computer, and the live server ' + (age === null ? 'does not say when it last read it' : 'last read it ' + age + ' min ago'));
}
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
