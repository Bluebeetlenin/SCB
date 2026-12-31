// A pull request may only merge by itself after the full check has passed on its current commit.
// Run: node scripts/local-test/auto-merge-gate.test.js
const fs = require('fs'), path = require('path');
const { decide } = require('../auto-merge-gate');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const repo = { full_name: 'o/r' };
const pr = (x = {}, head = {}) => ({ number: 1, draft: false, labels: [], base: { repo }, head: { ref: 'claude/a', sha: 'abc', repo, ...head }, ...x });
const run = (conclusion, x = {}) => ({ id: 1, name: 'full-check', status: 'completed', conclusion, app: { slug: 'github-actions' }, ...x });
const go = (p, r, sha = 'abc', files = ['js/a.js']) => decide(p, r, sha, files).go;

ok(go(pr(), [run('success')]), 'merges when the full check passed');
ok(!go(pr(), []), 'waits when the full check has not started');
ok(!go(pr(), [run(null, { status: 'in_progress' })]), 'waits while it is running');
for (const c of ['failure', 'cancelled', 'timed_out', 'skipped']) ok(!go(pr(), [run(c)]), 'refuses a check that ended as ' + c);
ok(!go(pr(), [run('success'), run('failure', { id: 2 })]), 'the newest run counts: a later failure blocks');
ok(go(pr(), [run('failure'), run('success', { id: 2 })]), 'and a later pass unblocks');
ok(!go(pr(), [run('success', { app: { slug: 'other' } })]), 'ignores a check of the same name from another app');
ok(!go(pr(), [run('success', { name: 'cross-browser' })]), 'another check passing is not enough');
ok(!go(pr({ draft: true }), [run('success')]), 'refuses a draft');
ok(!go(pr({ labels: [{ name: 'hold' }] }), [run('success')]), 'refuses a held pull request');
ok(!go(pr({}, { ref: 'other/a' }), [run('success')]), 'refuses a non-claude branch');
ok(!go(pr({}, { repo: { full_name: 'x/r' } }), [run('success')]), 'refuses a fork');
ok(!go(pr(), [run('success')], 'old'), 'refuses a commit that is no longer the head');
ok(!go({}, [run('success')]), 'does nothing without a pull request');

for (const f of ['.github/workflows/auto-merge.yml', 'scripts/auto-merge-gate.js', 'scripts/csp_check.py', '.claude/settings.json'])
  ok(!go(pr(), [run('success')], 'abc', ['js/a.js', f]), 'a change to ' + f + ' is merged by hand');
ok(!go(pr(), [run('success')], 'abc', []), 'an unknown file list never merges');

const root = path.join(__dirname, '..', '..', '.github', 'workflows');
const merge = fs.readFileSync(path.join(root, 'auto-merge.yml'), 'utf8');
const checks = fs.readFileSync(path.join(root, 'pr-checks.yml'), 'utf8');
ok(/workflows:\s*\['PR checks'\]/.test(merge) && /^name: PR checks$/m.test(checks), 'auto-merge starts when "PR checks" finishes');
ok(/node scripts\/auto-merge-gate\.js/.test(merge), 'the workflow asks the gate');
ok(/ref: scb\/main\n/.test(merge) && /working-directory: pr\n\s+run: python3 \.\.\/scripts\/csp_check\.py repo/.test(merge), 'the deciding scripts come from scb/main, not from the pull request');
ok(/if: steps\.gate\.outputs\.go == 'true'\n\s+id: merge|id: merge\n\s+if: steps\.gate\.outputs\.go == 'true'/.test(merge), 'the merge step runs only when the gate says so');
ok(/^  full-check:$/m.test(checks), 'the job is still called full-check');

console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
