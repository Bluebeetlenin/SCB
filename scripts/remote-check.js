// Runs a manual GitHub workflow on GitHub's machines and prints its result, so the gauntlet can do checks the
// Claude sandbox cannot (real LiveKit media, other browsers, emulators). No secret is read or printed.
// Usage: node scripts/remote-check.js <workflow-file.yml> [--ref scb/main] [--timeout-min 12]
// Exit 0 = the run succeeded, 1 = it failed or timed out. Prints PASS/FAIL/WARN lines from the job log.
const { execFileSync } = require('child_process');
const wf = process.argv[2]; const ref = (process.argv.indexOf('--ref') > 0 && process.argv[process.argv.indexOf('--ref') + 1]) || 'scb/main';
const limit = Number((process.argv.indexOf('--timeout-min') > 0 && process.argv[process.argv.indexOf('--timeout-min') + 1]) || 12) * 60000;
if (!/^[\w.-]+\.yml$/.test(wf || '')) { console.error('usage: node scripts/remote-check.js <workflow-file.yml>'); process.exit(2); }
const repo = process.env.SCB_REPO || 'Bluebeetlenin/SCB';
const gh = (...a) => execFileSync('gh', ['api', ...a], { encoding: 'utf8', maxBuffer: 64 << 20 });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const before = new Date(Date.now() - 5000).toISOString();
  gh('-X', 'POST', `repos/${repo}/actions/workflows/${wf}/dispatches`, '-f', `ref=${ref}`);
  console.log(`started ${wf} on ${ref}`);
  let run = null; const t0 = Date.now();
  while (Date.now() - t0 < limit) {
    await sleep(8000);
    const r = JSON.parse(gh(`repos/${repo}/actions/workflows/${wf}/runs?event=workflow_dispatch&per_page=5`)).workflow_runs
      .filter(x => x.created_at >= before)[0];
    if (r) { run = r; if (r.status === 'completed') break; }
  }
  if (!run || run.status !== 'completed') { console.log('FAIL timed out waiting for the run'); process.exit(1); }
  try {
    const jobs = JSON.parse(gh(`repos/${repo}/actions/runs/${run.id}/jobs`)).jobs;
    for (const j of jobs) {
      console.log(`job ${j.name}: ${j.conclusion}`);
      const log = gh(`repos/${repo}/actions/jobs/${j.id}/logs`);
      log.split('\n').map(l => l.replace(/^[0-9T:.Z-]+\s/, '')).filter(l => /^\s*(PASS|FAIL|WARN)\b|NOT VERIFIED|all passed|FAILED/.test(l)).forEach(l => console.log(l.slice(0, 200)));
    }
  } catch (e) { console.log('(could not read the job log: ' + String(e.message).split('\n')[0] + ')'); }
  console.log(`${run.conclusion === 'success' ? 'PASS' : 'FAIL'} ${wf} ${run.conclusion} ${run.html_url}`);
  process.exit(run.conclusion === 'success' ? 0 : 1);
})();
