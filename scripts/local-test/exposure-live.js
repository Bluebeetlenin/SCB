// Read-only check of the LIVE site: internal files must not be served.
//   node scripts/local-test/exposure-live.js [--url=https://socloudybro.vercel.app]
// Only GET. For every internal file in the repo it fetches the same path on the live site and fails if the
// answer is the file itself (the live site answers an unknown path with the app page, which is fine).
// Also probes common leak paths (.git, .env, worker source). Exit 1 on any failure.
const fs = require('fs'), path = require('path'), https = require('https'), { execSync } = require('child_process');
const root = path.join(__dirname, '..', '..');
const urlArg = process.argv.find(a => a.startsWith('--url='));
const BASE = (urlArg ? urlArg.slice(6) : 'https://socloudybro.vercel.app').replace(/\/$/, '');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const get = p => new Promise((res, rej) => https.get(BASE + '/' + p, { maxHeaderSize: 131072, headers: { 'Cache-Control': 'no-cache' } }, r => { let d = ''; r.on('data', c => { if (d.length < 400000) d += c; }); r.on('end', () => res({ status: r.statusCode, type: r.headers['content-type'] || '', body: d })); }).on('error', rej));
const PUBLIC = /^(SoCloudyBro\.html|sw\.js|robots\.txt|favicon\.svg|manifest\.webmanifest|sitemap\.xml|THIRD_PARTY_NOTICES\.md|rain-bg\.mp4|vercel\.json|\.gitignore|\.vercelignore|\.well-known\/|js\/|css\/|i18n\/|images\/|emoji\/)/;
(async () => {
  console.log('Exposure check (live) · ' + BASE + '\n');
  const files = execSync('git ls-files', { cwd: root, encoding: 'utf8' }).split('\n').filter(f => f && !PUBLIC.test(f));
  // One sample per internal folder keeps this to a few dozen requests.
  const seen = new Set(), pick = files.filter(f => { const t = f.includes('/') ? f.split('/')[0] : f; const key = f.includes('/') ? t : f; if (f.includes('/') && seen.has(t)) return false; seen.add(t); return true; });
  for (const f of pick) {
    let r; try { r = await get(f); } catch (e) { ok(false, f + ': request failed ' + e.message); continue; }
    const mine = (() => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { return ''; } })();
    const probe = mine.split('\n').map(l => l.trim()).filter(l => l.length > 30).slice(0, 3);
    const leaked = r.status === 200 && probe.length && probe.every(l => r.body.includes(l));
    ok(!leaked, f + (leaked ? ' IS SERVED PUBLICLY (' + r.type + ')' : ' is not served'));
  }
  for (const p of ['.git/config', '.git/HEAD', '.env', '.dev.vars', 'worker/worker.js', 'worker/wrangler.toml', 'scripts/gauntlet.js', 'package.json', '.github/workflows/auto-merge.yml']) {
    let r; try { r = await get(p); } catch (e) { ok(false, p + ': request failed'); continue; }
    const asApp = /text\/html/.test(r.type) && /<title>/i.test(r.body) || r.status === 404 || r.status === 403;
    ok(asApp, p + ' answers ' + r.status + ' ' + r.type.split(';')[0] + (asApp ? '' : ' (looks like a real file)'));
  }
  const h = await get('SoCloudyBro.html'); ok(h.status === 200, 'the app page still answers 200');
  console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
