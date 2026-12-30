// Would each open pull request still merge into scb/main? Read-only: nothing is checked out, pushed or commented.
// Run: node scripts/gauntlet-layers/open-prs.js   (needs gh, signed in)
const { spawnSync } = require('child_process');
const sh = (c, a) => spawnSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 26 });
const list = sh('gh', ['pr', 'list', '--state', 'open', '--limit', '50', '--json', 'number,title,headRefOid']);
if (list.status !== 0) { console.log('NOT VERIFIED: gh could not list pull requests'); process.exit(3); }
if (sh('git', ['fetch', '-q', 'origin', 'scb/main']).status !== 0) { console.log('NOT VERIFIED: could not fetch scb/main'); process.exit(3); }
let failed = 0;
const prs = JSON.parse(list.stdout);
for (const pr of prs) {
  const name = '#' + pr.number + ' ' + pr.title;
  if (sh('git', ['fetch', '-q', 'origin', 'pull/' + pr.number + '/head']).status !== 0) { console.log('  FAIL could not fetch ' + name); failed++; continue; }
  const m = sh('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', 'origin/scb/main', pr.headRefOid]);
  const behind = sh('git', ['rev-list', '--count', pr.headRefOid + '..origin/scb/main']).stdout.trim();
  if (m.status === 0) console.log('  PASS ' + name + ' merges cleanly (' + behind + ' behind)');
  else if (m.status === 1) console.log('  WARN ' + name + ' conflicts in ' + m.stdout.trim().split('\n').slice(1).join(', ') + ' (' + behind + ' behind)');
  else { console.log('  FAIL ' + name + ': merge could not be tried'); failed++; }
}
console.log(prs.length + ' open pull request(s) checked');
process.exit(failed ? 1 : 0);
