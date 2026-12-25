#!/usr/bin/env node
/**
 * SCB full check: every automatic check in one run. Read-only, no network,
 * no real data. Usage: node scripts/full-check.js [--quick]
 * Exit code 1 if anything fails. Add new tests to the lists below.
 */
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const quick = process.argv.includes('--quick');
const verbose = process.argv.includes('--verbose');
// --changed: only the tests that name a changed file or one of its functions.
const onlyChanged = process.argv.includes('--changed');
const results = [];

function run(name, cmd, args, opts = {}) {
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', timeout: opts.timeout || 240000 });
  const ok = r.status === 0;
  results.push({ name, ok, ms: Date.now() - t, out: ((r.stdout || '') + (r.stderr || '')).trim() });
}
function inline(name, fn) {
  const t = Date.now();
  try { const msgs = fn() || []; results.push({ name, ok: msgs.length === 0, ms: Date.now() - t, out: msgs.join('\n') }); }
  catch (e) { results.push({ name, ok: false, ms: Date.now() - t, out: String(e && e.stack || e) }); }
}
const walk = (d, ext, acc = []) => {
  for (const f of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p, ext, acc); else if (f.name.endsWith(ext)) acc.push(p);
  }
  return acc;
};
const html = fs.readFileSync(path.join(root, 'SoCloudyBro.html'), 'utf8');

// 1. Syntax of every script
inline('JS syntax (every file in js/, worker/, scripts/)', () => {
  const bad = [];
  for (const f of [...walk('js', '.js'), ...walk('scripts', '.js'), 'worker/worker.js']) {
    const r = spawnSync('node', ['--check', f], { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) bad.push(f + ': ' + (r.stderr || '').split('\n').slice(0, 3).join(' '));
  }
  return bad;
});

// 2. HTML wiring: every referenced asset exists, stamps are current, no dup ids
inline('HTML assets exist and ?v= stamps are current', () => {
  const bad = [], crypto = require('crypto');
  const re = /(?:src|href)="(\/(?:js|css|i18n)\/[^"?]+)\?v=([0-9a-f]+)"/g; let m;
  while ((m = re.exec(html))) {
    const f = path.join(root, m[1]);
    if (!fs.existsSync(f)) { bad.push('missing file ' + m[1]); continue; }
    const v = crypto.createHash('sha256').update(fs.readFileSync(f).toString('latin1').replace(/\r/g, ''), 'latin1').digest('hex').slice(0, 10);
    const v2 = crypto.createHash('sha256').update(Buffer.from(fs.readFileSync(f)).filter(b => b !== 13)).digest('hex').slice(0, 10);
    if (m[2] !== v && m[2] !== v2) bad.push('stale ?v= stamp on ' + m[1] + ' (re-run the stamp step)');
  }
  return bad;
});
inline('Every js/ and css/ file is loaded by the HTML', () => {
  const bad = [];
  for (const f of [...walk('js', '.js'), ...walk('css', '.css')]) {
    const rel = '/' + f.split(path.sep).join('/');
    if (!html.includes(rel)) bad.push('not referenced in SoCloudyBro.html: ' + rel);
  }
  return bad;
});
inline('No duplicate element IDs in the HTML (Google widget ID excluded)', () => {
  const seen = {}, bad = [], re = /\sid="([^"$\{]+)"/g; let m;
  while ((m = re.exec(html))) { if (m[1] === 'button-label') continue; if (seen[m[1]]) bad.push('duplicate id: ' + m[1]); seen[m[1]] = 1; }
  return bad;
});

// 3. Project rules from CLAUDE.md that can be grepped
inline('Rule: no onclick= built from variables in JS strings (CSP blocks them)', () => {
  const bad = [];
  for (const f of walk('js', '.js')) {
    fs.readFileSync(path.join(root, f), 'utf8').split('\n').forEach((l, i) => {
      if (/^\s*(\/\/|\*)/.test(l)) return;
      const re = /\sonclick=\\?"([^"]*)"?/g; let m;
      while ((m = re.exec(l))) { if (/\$\{|'\s*\+|\+\s*'/.test(m[1])) { bad.push(f + ':' + (i + 1) + ' ' + l.trim().slice(0, 100)); break; } }
    });
  }
  return bad;
});
inline('Rule: every Firebase .on(...) has an error callback', () => {
  const bad = [];
  for (const f of walk('js', '.js')) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const re = /\.on\(\s*['"](value|child_added|child_changed|child_removed)['"]/g; let m;
    while ((m = re.exec(src))) {
      if (/^\s*(\/\/|\*)/.test(src.slice(src.lastIndexOf('\n', m.index) + 1, m.index + 4))) continue;
      let depth = 0, i = m.index + 3, end = -1;
      for (; i < src.length; i++) { if (src[i] === '(') depth++; else if (src[i] === ')') { depth--; if (depth === 0) { end = i; break; } } }
      const call = src.slice(m.index, end + 1);
      if (!/,\s*\(?\s*(err|e|error)\s*\)?\s*=>|,\s*function\s*\(\s*(err|e|error)\s*\)/.test(call)) {
        bad.push(f + ':' + src.slice(0, m.index).split('\n').length + ' .on(' + m[1] + ') has no error callback');
      }
    }
  }
  return bad;
});
inline('Rule: no money features (payments, crypto, tips, ads, subscriptions)', () => {
  const bad = [], re = /\b(stripe|checkout\.session|add_to_cart|buy now|premium plan|subscribe now|crypto wallet|nft|adsbygoogle|tip jar|donat(e|ion))\b/i;
  for (const f of [...walk('js', '.js'), 'SoCloudyBro.html']) {
    fs.readFileSync(path.join(root, f), 'utf8').split('\n').forEach((l, i) => { if (re.test(l) && !/no money|never|not allowed/i.test(l)) bad.push(f + ':' + (i + 1) + ' ' + l.trim().slice(0, 100)); });
  }
  return bad;
});

// 4. Translations: valid JSON, placeholders match, every catalogue covers the core
inline('i18n catalogues: valid JSON, placeholders match, nothing empty', () => {
  const bad = [], dir = path.join(root, 'i18n');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== '_source.json')) {
    let cat; try { cat = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { bad.push(f + ' is not valid JSON'); continue; }
    for (const [k, v] of Object.entries(cat)) {
      if (!String(v).trim()) bad.push(f + ': empty translation for "' + k.slice(0, 40) + '"');
      const a = (k.match(/\{\d+\}/g) || []).sort().join(), b = (String(v).match(/\{\d+\}/g) || []).sort().join();
      if (a !== b) bad.push(f + ': placeholder mismatch in "' + k.slice(0, 40) + '"');
    }
  }
  return bad;
});

// 4b. Wiring that no browser test would notice until a user hits it
inline('Every data-act has a handler, and every dialog that is opened exists', () => {
  const bad = [], jsFiles = walk('js', '.js');
  const src = jsFiles.map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]).concat([['SoCloudyBro.html', html]]);
  const widgets = fs.readFileSync(path.join(root, 'js/ui/widgets.js'), 'utf8');
  const at = widgets.indexOf("e.target.closest('[data-act]')");
  const cases = new Set([...widgets.slice(at).matchAll(/case\s+'([^']+)'/g)].map(m => m[1]));
  const other = new Set();
  for (const [, t] of src) for (const m of t.matchAll(/\[data-act=\\?["']?([\w-]+)|\.act\s*===?\s*'([\w-]+)'|dataset\.act\s*===?\s*'([\w-]+)'/g)) other.add(m[1] || m[2] || m[3]);
  const seen = new Set();
  for (const [f, t] of src) for (const m of t.matchAll(/data-act=\\?["']([\w-]+)\\?["']/g)) {
    if (!seen.has(m[1]) && !cases.has(m[1]) && !other.has(m[1])) { seen.add(m[1]); bad.push('data-act="' + m[1] + '" in ' + f + ' has no handler'); }
  }
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  const built = id => src.some(([, t]) => new RegExp('id=\\\\?["\']' + id + '\\\\?["\']|\\.id\\s*=\\s*[\'"]' + id + '[\'"]|id:\\s*[\'"]' + id + '[\'"]').test(t));
  const seenM = new Set();
  for (const [f, t] of src) for (const m of t.matchAll(/(?:openModal|closeModal)\(\s*['"]([\w-]+)['"]/g)) {
    if (!seenM.has(m[1]) && !ids.has(m[1]) && !built(m[1])) { seenM.add(m[1]); bad.push('dialog "' + m[1] + '" (' + f + ') is not in the HTML and is not built by any script'); }
  }
  return bad;
});

// 5. CSP, the existing validator, and every test file
const changed = !onlyChanged ? [] : require('child_process').execSync('git diff --name-only origin/scb/main; git ls-files --others --exclude-standard', { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const needles = changed.filter(f => /^(js|css|worker|scripts)\//.test(f) && fs.existsSync(path.join(root, f))).flatMap(f => [path.basename(f), ...(f.startsWith('js/') ? [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/^(?:async )?function (\w{6,})/gm)].map(m => m[1]) : [])]);
// Always run with --changed: the guards, the security tests and one sweep of each main area.
const CORE = /^(guards|exposure|secret-scan|security-scan|security-regress|content-guard|reaction-xss|public-pii-guard|smoke|walkthrough|ui-crawl|features|features-logic|integration|devices|convo-index|modal-stack|rules|rules-attack)\.test\./;
const wanted = (f, dir) => !onlyChanged || CORE.test(f) || changed.includes(dir + '/' + f) || needles.some(n => fs.readFileSync(path.join(root, dir, f), 'utf8').includes(n));
run('CSP hashes match vercel.json', 'python3', ['scripts/csp_check.py', 'repo']);
for (const f of fs.readdirSync(path.join(root, 'scripts/local-test')).filter(f => f.endsWith('.test.js')).sort()) {
  if (quick && !/integration|devices|convo-index/.test(f)) continue;
  if (!wanted(f, 'scripts/local-test')) continue;
  run('local-test/' + f, 'node', ['scripts/local-test/' + f], { timeout: 300000 });
}
for (const f of fs.readdirSync(path.join(root, 'worker/test')).filter(f => f.endsWith('.mjs') && wanted(f, 'worker/test')).sort()) run('worker/test/' + f, 'node', ['worker/test/' + f]);

// Report
let failed = 0;
console.log('\nSCB full check' + (quick ? ' (quick)' : '') + (onlyChanged ? ' (changed only)' : '') + '\n');
for (const r of results) {
  if (!r.ok || verbose) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + '  (' + (r.ms / 1000).toFixed(1) + 's)');
  if (!r.ok) { failed++; console.log(r.out.split('\n').slice(-25).map(l => '     ' + l).join('\n')); }
}
console.log('\n' + (results.length - failed) + '/' + results.length + ' passed' + (failed ? ', ' + failed + ' FAILED' : ''));
process.exit(failed ? 1 : 0);
