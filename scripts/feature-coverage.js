// Shows which parts of the site have automated tests and which have none (read-only, informational).
// Run: node scripts/feature-coverage.js [--gaps]
// A function counts as "covered" when some test file in scripts/local-test or worker/test mentions it by name.
const fs = require('fs'), path = require('path'); const root = path.join(__dirname, '..');
const walk = (d, o = []) => { for (const f of fs.readdirSync(path.join(root, d))) { const p = d + '/' + f; if (fs.statSync(path.join(root, p)).isDirectory()) walk(p, o); else if (p.endsWith('.js')) o.push(p); } return o; };
const tests = [...fs.readdirSync(path.join(root, 'scripts/local-test')).filter(f => f.endsWith('.js')).map(f => ['scripts/local-test/' + f, fs.readFileSync(path.join(root, 'scripts/local-test', f), 'utf8')]),
  ...fs.readdirSync(path.join(root, 'worker/test')).filter(f => f.endsWith('.mjs')).map(f => ['worker/test/' + f, fs.readFileSync(path.join(root, 'worker/test', f), 'utf8')])];
// Whole-page sweeps (ui-crawl, smoke, modal-shots) touch many files without naming their functions, so they are listed apart.
const rows = [];
for (const f of walk('js').sort()) {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  const fns = [...new Set([...s.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]))];
  const covered = fns.filter(fn => tests.some(([, t]) => new RegExp('\\b' + fn.replace(/\$/g, '\\$') + '\\b').test(t)));
  rows.push({ f, lines: s.split('\n').length, fns: fns.length, covered: covered.length, by: [...new Set(tests.filter(([, t]) => covered.some(fn => new RegExp('\\b' + fn + '\\b').test(t))).map(([n]) => path.basename(n)))].slice(0, 3) });
}
const gaps = process.argv.includes('--gaps');
console.log('file'.padEnd(34) + 'lines'.padStart(6) + 'funcs'.padStart(7) + 'named in a test'.padStart(17) + '  tests');
for (const r of rows) { if (gaps && r.covered > 0) continue; console.log(r.f.padEnd(34) + String(r.lines).padStart(6) + String(r.fns).padStart(7) + String(r.covered).padStart(17) + '  ' + (r.fns && !r.covered ? 'NO DIRECT TEST' : r.by.join(', '))); }
const tf = rows.reduce((a, r) => a + r.fns, 0), tc = rows.reduce((a, r) => a + r.covered, 0);
console.log('\n' + tc + ' of ' + tf + ' functions are named in a test (' + Math.round(100 * tc / tf) + '%). Whole-page sweeps (ui-crawl, smoke, modal-shots, screens) exercise more than this counts.');
