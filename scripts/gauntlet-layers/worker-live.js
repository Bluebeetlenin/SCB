// Is the live Worker the one on scb/main? One GET of /health; no key, nothing written.
// Run: node scripts/gauntlet-layers/worker-live.js
const { execFileSync } = require('child_process');
const URL_ = 'https://socloudybro-firebase-rules.steveemil7.workers.dev/health';
(async () => {
  let live, want;
  try { live = await (await fetch(URL_, { signal: AbortSignal.timeout(20000) })).json(); }
  catch (e) { console.log('NOT VERIFIED: /health did not answer (' + e.message + ')'); process.exit(3); }
  try { want = /WORKER_VERSION = '([^']+)'/.exec(execFileSync('git', ['show', 'origin/scb/main:worker/worker.js'], { encoding: 'utf8', maxBuffer: 1 << 26 }))[1]; }
  catch (e) { console.log('NOT VERIFIED: could not read the version on origin/scb/main'); process.exit(3); }
  const bad = [];
  if (live.version !== want) bad.push('live Worker is ' + live.version + ', scb/main has ' + want);
  for (const k of ['ok', 'serviceAccount', 'project', 'backupCodes']) if (live[k] !== true) bad.push('/health says ' + k + ' is ' + live[k]);
  bad.forEach(b => console.log('  FAIL ' + b));
  if (!bad.length) console.log('  PASS live Worker ' + live.version + ' matches scb/main');
  process.exit(bad.length ? 1 : 0);
})();
