// The LiveKit check workflow downloads only the files it lists. Every repo file the
// check script reads must be on that list, or the job fails on GitHub only.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const script = read('scripts/local-test/livekit-live.js');
const listed = read('.github/workflows/livekit-check.yml')
  .split('sparse-checkout: |')[1].split('sparse-checkout-cone-mode')[0]
  .split('\n').map(l => l.trim()).filter(Boolean);
const used = [...new Set([...script.matchAll(/path\.join\(root, '([^']+)'\)/g)].map(m => m[1]))];
const missing = used.filter(f => !listed.includes(f) && f !== 'vercel.json');
if (!used.length) { console.log('FAIL found no files read by livekit-live.js'); process.exit(1); }
if (missing.length) { console.log('FAIL the workflow does not download: ' + missing.join(', ')); process.exit(1); }
console.log('PASS the workflow downloads all ' + used.length + ' files the check reads');
