// The nightly hash refresh must go through a pull request: scb/main refuses direct pushes.
const fs = require('fs'), path = require('path');
const y = fs.readFileSync(path.join(__dirname, '../../.github/workflows/refresh-sri-hashes.yml'), 'utf8');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
ok(!/git push\s*$/m.test(y) && !/push[^\n]*scb\/main/.test(y), 'never pushes to scb/main');
ok(/gh pr create --base scb\/main --head bot\/sri-hashes/.test(y), 'opens a pull request from a bot/ branch, which never auto-merges');
ok(/pull-requests: write/.test(y), 'may open pull requests');
ok(!/run: \|[\s\S]*\$\{\{ steps\./.test(y), 'step output reaches the shell through env only');
console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
