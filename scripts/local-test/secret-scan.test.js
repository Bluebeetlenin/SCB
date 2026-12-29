// Offline: no key, token or private key may be committed. Scans every tracked text file.
//   node scripts/local-test/secret-scan.test.js
// The Firebase web apiKey (AIza...) is public by design and is not flagged. A deliberate fake in a test: add "scan-ok" on that line.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const root = path.join(__dirname, '..', '..');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
// Built from pieces so this file does not match itself.
const P = [
  ['private key block', new RegExp('-----BEGIN ' + '(?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----(?:\\\\n|\\s)*[A-Za-z0-9+/]{20,}')],
  ['service account key', new RegExp('"private_' + 'key"\\s*:\\s*"-----')],
  ['AWS-style access key', new RegExp('\\bAKIA' + '[0-9A-Z]{16}\\b')],
  ['GitHub token', new RegExp('\\b(?:ghp|gho|ghs|ghu|ghr)_' + '[A-Za-z0-9]{30,}')],
  ['GitHub fine-grained token', new RegExp('github_pat_' + '[A-Za-z0-9_]{30,}')],
  ['Anthropic key', new RegExp('sk-ant-' + '[A-Za-z0-9_-]{20,}')],
  ['Slack token', new RegExp('\\bxox[abprs]-' + '[A-Za-z0-9-]{10,}')],
  ['Stripe-style secret', new RegExp('\\b[sr]k_(?:live|test)_' + '[A-Za-z0-9]{16,}')],
  ['Backblaze application key', new RegExp('\\bK00[0-9]' + '[A-Za-z0-9+/]{27,}')],
  ['signed token (JWT)', new RegExp('\\beyJ[A-Za-z0-9_-]{15,}\\.' + 'eyJ[A-Za-z0-9_-]{15,}\\.[A-Za-z0-9_-]{10,}')],
  ['password in a URL', new RegExp('https?://[^/\\s:@]+:' + '[^/\\s:@]{4,}@[\\w.-]+')],
];
const files = execSync('git ls-files', { cwd: root, encoding: 'utf8' }).split('\n').filter(f => f && !/\.(png|jpe?g|webp|gif|ico|mp4|woff2?|ttf|pdf|zip|gz)$/i.test(f));
let scanned = 0; const hits = [];
for (const f of files) {
  let t; try { t = fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { continue; } if (t.length > 3e6 || t.includes('\u0000')) continue; scanned++;
  t.split('\n').forEach((line, i) => { if (line.includes('scan-ok')) return; for (const [name, re] of P) if (re.test(line)) hits.push(f + ':' + (i + 1) + '  ' + name); });
}
ok(scanned > 100, 'scanned ' + scanned + ' tracked files');
ok(hits.length === 0, 'no secrets found' + (hits.length ? ':\n    ' + hits.slice(0, 20).join('\n    ') + '\n    (values are never printed)' : ''));
const gi = fs.readFileSync(path.join(root, '.gitignore'), 'utf8'); ok(/\.env|\.dev\.vars/.test(gi), '.gitignore covers .env / .dev.vars files');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
