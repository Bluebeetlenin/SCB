// Decides whether .github/workflows/auto-merge.yml may merge a pull request right now.
// Run: node scripts/auto-merge-gate.js <pr.json> <check-runs.json> <head sha> <changed files.txt>
// Prints go=true or go=false (for $GITHUB_OUTPUT); the reason goes to stderr.
const fs = require('fs');

// Changes here decide what merges, what deploys and what runs with secrets: a person merges them.
const BY_HAND = /^(\.github\/|\.claude\/(settings|hooks)|scripts\/(auto-merge-gate\.js|csp_check\.py)$)/;

function decide(pr, runs, sha, files) {
  const no = (why) => ({ go: false, why });
  if (!pr || !pr.number) return no('no open pull request into scb/main for this branch');
  if (pr.draft) return no('the pull request is a draft');
  if (!String(pr.head.ref).startsWith('claude/')) return no('not a claude/* branch');
  if (!pr.head.repo || pr.head.repo.full_name !== pr.base.repo.full_name) return no('the branch is in another repository');
  if ((pr.labels || []).some(l => l.name === 'hold')) return no('on hold');
  if (pr.head.sha !== sha) return no('the branch has moved on');
  const latest = (runs || [])
    .filter(r => r.name === 'full-check' && r.app && r.app.slug === 'github-actions')
    .sort((a, b) => b.id - a.id)[0];
  if (!latest) return no('the full check has not started');
  if (latest.status !== 'completed') return no('the full check is still running');
  if (latest.conclusion !== 'success') return no('the full check did not pass (' + latest.conclusion + ')');
  if (!Array.isArray(files) || !files.length) return no('the list of changed files is missing');
  if (files.length >= 3000) return no('too many files to check: merge by hand');
  const guarded = files.find(f => BY_HAND.test(f));
  if (guarded) return no('it changes ' + guarded + ': merge by hand');
  return { go: true, why: 'the full check passed' };
}
module.exports = { decide };

if (require.main === module) {
  const [prFile, runsFile, sha, filesFile] = process.argv.slice(2);
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const files = filesFile ? fs.readFileSync(filesFile, 'utf8').split('\n').filter(Boolean) : [];
  const r = decide(read(prFile), read(runsFile), sha, files);
  console.error((r.go ? 'Merging: ' : 'Not merging: ') + r.why);
  console.log('go=' + r.go);
}
