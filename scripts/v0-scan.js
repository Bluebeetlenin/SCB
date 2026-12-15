// Scans what a v0 branch changed against SCB's hard rules and prints a short markdown checklist.
// Read-only. Run: git diff origin/scb/main...HEAD | node scripts/v0-scan.js
'use strict';
const RULES = [
  { id: 'react', re: /(^|\W)(import\s+.*from\s+['"]react|className=|useState\(|<\/?[A-Z][A-Za-z]+[ />])/, file: /\.(jsx|tsx|js|html)$/, text: 'React-style code. Port to plain HTML and JS.' },
  { id: 'onclick', re: /\bonclick\s*=\s*\\?["']/i, file: /\.js$/, text: 'Inline onclick string in JS. Use data-act or .onclick = (CSP).' },
  { id: 'money', re: /(payment|checkout|subscri|premium|tip jar|stripe|donat)/i, file: /\.(js|html|css)$/, text: 'Looks like a money feature. Not allowed.' },
  { id: 'log', re: /\bconsole\.log\(/, file: /\.js$/, text: 'console.log left in. Remove it.' },
  { id: 'html', re: /innerHTML\s*[+]?=.*\$\{/, file: /\.js$/, text: 'innerHTML with a template value. Wrap user text in esc().' },
  { id: 'host', re: /https?:\/\/(?!socloudybro|www\.w3\.org|github\.com\/Bluebeetlenin)[a-z0-9.-]+\.[a-z]{2,}/i, file: /\.(js|html|css)$/, text: 'New outside address. The CSP blocks unknown hosts: ask first.' },
];
const BAD_FILES = /(^|\/)(package\.json|package-lock\.json|next\.config\.[a-z]+|tailwind\.config\.[a-z]+|[^/]+\.(jsx|tsx))$/;

// Pure: unified diff text in, findings out.
function scan(diff) {
  const found = [], files = [];
  let file = '';
  for (const line of String(diff || '').split('\n')) {
    const m = line.match(/^\+\+\+ b\/(.+)$/);
    if (m) { file = m[1]; files.push(file); if (BAD_FILES.test(file)) found.push({ id: 'file', file, text: 'Build or React file. SCB has no build step: port to plain HTML.' }); continue; }
    if (!file || line[0] !== '+' || line.startsWith('+++')) continue;
    for (const r of RULES) if (r.file.test(file) && r.re.test(line.slice(1))) found.push({ id: r.id, file, text: r.text });
  }
  const seen = new Set();
  return { files, found: found.filter(f => { const k = f.id + f.file; if (seen.has(k)) return false; seen.add(k); return true; }) };
}

function report(res) {
  const L = ['**v0 port check** (automatic, read-only)', ''];
  L.push(res.files.length + ' file' + (res.files.length === 1 ? '' : 's') + ' changed.');
  if (!res.found.length) L.push('', 'No rule problems found in the changed lines.');
  else { L.push('', res.found.length + ' thing' + (res.found.length === 1 ? '' : 's') + ' to fix before it can merge:'); for (const f of res.found) L.push('- `' + f.file.replace(/[`\r\n]/g, '') + '`: ' + f.text); }
  L.push('', 'Still manual: look at the Vercel preview at 390px and desktop, dark and light; add a test in `scripts/local-test/`; the owner merges by hand.');
  return L.join('\n');
}

module.exports = { scan, report };
if (require.main === module) { let d = ''; process.stdin.on('data', c => d += c).on('end', () => console.log(report(scan(d)))); }
