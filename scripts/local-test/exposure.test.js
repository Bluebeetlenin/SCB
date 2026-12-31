// Offline: every file in the repo root that is not part of the website must be listed in .vercelignore,
// or Vercel serves it to the public (this happened with the rules JSONs and internal docs, Dec 18 2026).
//   node scripts/local-test/exposure.test.js
// Public on purpose: the page, the service worker, the licence notice the app links to, the intro video, vercel.json, .well-known.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const root = path.join(__dirname, '..', '..');
const PUBLIC_ROOT = new Set(['SoCloudyBro.html', 'sw.js', 'THIRD_PARTY_NOTICES.md', 'rain-bg.mp4', 'robots.txt', 'favicon.svg', 'manifest.webmanifest', 'sitemap.xml', 'api', 'vercel.json', '.vercelignore', '.gitignore']);
const PUBLIC_DIRS = new Set(['js', 'css', 'i18n', 'images', 'emoji', '.well-known']);
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const ignore = fs.readFileSync(path.join(root, '.vercelignore'), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
const tracked = execSync('git ls-files --cached --others --exclude-standard', { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const tops = [...new Set(tracked.map(f => f.split('/')[0]))];
const internal = tops.filter(t => !PUBLIC_ROOT.has(t) && !PUBLIC_DIRS.has(t));
console.log('internal files and folders that must not be served: ' + internal.join(', '));
for (const t of internal) ok(ignore.includes(t), t + ' is in .vercelignore');
for (const t of ignore) ok(fs.existsSync(path.join(root, t)) || !tops.includes(t), '.vercelignore entry ' + t + ' is not stale');
ok(!ignore.includes('SoCloudyBro.html') && !ignore.includes('js') && !ignore.includes('css'), 'the website itself is not ignored');
ok(ignore.includes('worker') && ignore.includes('scripts'), 'Worker and scripts are never served');
const rules = tracked.filter(f => /^DATABASE_RULES.*\.json$/.test(f)); ok(rules.length > 0 && rules.every(f => ignore.includes(f)), 'every DATABASE_RULES*.json is ignored (' + rules.length + ')');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
