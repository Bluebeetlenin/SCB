// The public copy carries no notes, plans or assistant settings, and nothing the app needs is missing.
// Run: node scripts/local-test/public-copy.test.js
const fs = require('fs'), os = require('os'), path = require('path');
const { copy } = require('../make-public-copy');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'scb-public-'));
const files = copy(out);
ok(!files.some(f => f.startsWith('.claude/') || f === 'CLAUDE.md' || f === 'HISTORY.md' || /(PLAN|BRIEF|SETUP)\.md$/.test(f) || f === 'PRIVATE-NOTES.md'), 'no notes, plans or assistant settings');
ok(['SoCloudyBro.html', 'vercel.json', 'worker/worker.js', 'sw.js', 'THIRD_PARTY_NOTICES.md'].every(f => files.includes(f)), 'the app and the server code are there');
ok(!fs.existsSync(path.join(out, '.git')), 'no history comes with it');
fs.rmSync(out, { recursive: true, force: true });
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
