// Upgrade path: use the released version, keep what the browser stored, then open this version with it.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), os = require('os'); const { execFileSync, spawnSync } = require('child_process');
const root = path.join(__dirname, '../..');
(async () => {
  const b = await chromium.launch();
  if (process.argv[2] === 'capture') { // runs with SCB_ROOT pointing at the released files
    const L = require('./lib'); const { p, ctx } = await L.openApp(b);
    await L.openChat(p, 'dm_1111_2222'); await p.fill('#msg-input', 'half-written before the update'); await p.evaluate(() => { onMsgInput(document.getElementById('msg-input')); setTheme('light'); }); await p.waitForTimeout(1000);
    fs.writeFileSync(process.argv[3], JSON.stringify(await ctx.storageState())); await b.close(); return;
  }
  const L = require('./lib'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scb-upgrade-')), old = path.join(tmp, 'released'), state = path.join(tmp, 'state.json');
  execFileSync('git', ['worktree', 'add', '-q', '--detach', old, 'origin/scb/main'], { cwd: root });
  try {
    const r = spawnSync('node', [__filename, 'capture', state], { env: { ...process.env, SCB_ROOT: old }, encoding: 'utf8', timeout: 120000 });
    L.ok(fs.existsSync(state), 'the released version runs', r.stdout + r.stderr);
    const { p, errs } = await L.openApp(b, { context: { storageState: state } });
    await L.openChat(p, 'dm_1111_2222');
    L.ok(!errs.length, 'this version starts on the released version\'s stored data', errs[0]);
    L.ok((await p.inputValue('#msg-input')) === 'half-written before the update', 'a half-written message survives the update', await p.inputValue('#msg-input'));
    L.ok(await p.evaluate(() => document.documentElement.getAttribute('data-theme') === 'light'), 'the chosen theme survives the update');
  } finally { spawnSync('git', ['worktree', 'remove', '--force', old], { cwd: root }); }
  await b.close(); L.done();
})().catch(e => require('./lib').crash(e));
