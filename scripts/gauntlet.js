#!/usr/bin/env node
// One command for the whole automatic Gauntlet. Runs every layer that needs no person, writes each log to <outDir>, prints one table.
//   node scripts/gauntlet.js [--quick] [--no-live] [--no-remote] [--no-retry] [--fresh] [--out=<dir>]
// Step 1 is not repeated if the full check passed on exactly these files in the last 24 hours (--fresh repeats it); its second try runs only what did not pass.
// A failed step runs once more: passing the second time is FLAKY, which is reported and still fails the run.
// --quick: fast subsets. --no-live: skip the live site. --no-remote: skip GitHub-runner workflows (LiveKit, logged-in live check).
// Needs: playwright. Optional: AXE=<axe.min.js> (accessibility), SCB_PW_BROWSERS=<dir with webkit+firefox installed> (cross-engine video), gh logged in (remote).
// Exit 1 if any step FAILS. SKIP means the step could not run here and says why; it is never counted as a pass.
require('./java-on-path');
const { spawnSync } = require('child_process');
// The WebKit/Firefox folder must only be used by the cross-engine step: other steps need the normal Chromium.
const fs = require('fs'), path = require('path'), os = require('os');
const WIN = process.platform === 'win32';
// On Windows Playwright keeps every engine in one folder, so the cross-engine steps can use it as it is.
const winPw = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
const EXTRA_PW = process.env.SCB_PW_BROWSERS || (WIN && fs.existsSync(winPw) && ['firefox', 'webkit'].every(n => fs.readdirSync(winPw).some(d => d.startsWith(n + '-'))) ? winPw : '');
if (WIN) process.env.PYTHONUTF8 = '1';
const has = f => process.argv.includes('--' + f); const quick = has('quick');
const outArg = (process.argv.find(a => a.startsWith('--out=')) || '').slice(6); const OUT = outArg || fs.mkdtempSync(path.join(os.tmpdir(), 'scb-gauntlet-')); fs.mkdirSync(OUT, { recursive: true });
const ROOT = path.resolve(__dirname, '..'); const rows = []; let n = 0;
function run(name, cmd, args, { timeout = 900, env = {}, okRe, warnRe, retryArgs } = {}) {
  const log = path.join(OUT, String(++n).padStart(2, '0') + '-' + name.replace(/\W+/g, '-').toLowerCase() + '.log'); const t0 = Date.now();
  const once = (a = args) => spawnSync(cmd, a, { cwd: ROOT, encoding: 'utf8', timeout: timeout * 1000, maxBuffer: 1 << 28, env: { ...process.env, ...env } });
  const bad = r => r.status !== 0 && r.status !== 3 || /^\s*FAIL\b/m.test(r.stdout || '') || (okRe && !okRe.test(r.stdout || ''));
  let r = once(); let text = (r.stdout || '') + (r.stderr || ''); fs.writeFileSync(log, text);
  let flaky = '';
  if (bad(r) && !has('no-retry')) { const first = (text.match(/^\s*FAIL\b.*$/m) || ['(no FAIL line)'])[0].trim(); const again = once(retryArgs); if (!bad(again)) { flaky = first; fs.writeFileSync(log.replace(/\.log$/, '-first-try.log'), text); r = again; text = (r.stdout || '') + (r.stderr || ''); fs.writeFileSync(log, text); } }
  const fails = (text.match(/^\s*FAIL\b/gm) || []).length; const warns = (text.match(/^\s*WARN\b/gm) || []).length; const secs = Math.round((Date.now() - t0) / 1000);
  let status = r.error && r.error.code === 'ETIMEDOUT' ? 'FAIL' : (r.status === 0 && !fails ? 'PASS' : 'FAIL'); if (okRe && !okRe.test(text)) status = 'FAIL';
  if (r.status === 3 && /^NOT VERIFIED/m.test(text)) status = 'SKIP';
  const last = text.trim().split('\n').filter(Boolean).pop() || ''; if (flaky && status === 'PASS') status = 'FLAKY';
  rows.push({ name, status, detail: (flaky ? 'failed once: ' + flaky.slice(0, 90) + '. ' : '') + (status === 'FAIL' ? (fails + ' FAIL line(s). ') : '') + (warns ? warns + ' warning(s). ' : '') + last.slice(0, 90), secs, log });
}
const skip = (name, why) => rows.push({ name, status: 'SKIP', detail: why, secs: 0, log: '' });
const which = c => spawnSync(WIN ? 'where' : 'which', [c]).status === 0;
if (which('git')) spawnSync('git', ['fetch', '-q', 'origin', 'scb/main'], { cwd: ROOT });

run('1 full-check (every automatic check)', 'node', ['scripts/full-check.js', ...(quick ? ['--quick'] : has('fresh') ? [] : ['--reuse'])], { timeout: 3000, retryArgs: quick ? undefined : ['scripts/full-check.js', '--failed'] });
run('2 coverage gaps', 'node', ['scripts/feature-coverage.js', '--gaps'], { timeout: 120 });
// The desktop sweep and the walkthrough are *.test.js files, so a full run of step 1 has already done them.
if (quick) run('3 click sweep desktop', 'node', ['scripts/local-test/ui-crawl.test.js'], { timeout: 600 });
run('3 click sweep phone', 'node', ['scripts/local-test/ui-crawl.test.js', '--mobile'], { timeout: 600 });
if (quick) run('5 feature walkthrough', 'node', ['scripts/local-test/walkthrough.test.js', ...(quick ? ['--quick'] : [])], { timeout: 600 });
run('5 languages', 'node', ['scripts/local-test/lang-sweep.js', ...(quick ? ['--quick'] : [])], { timeout: 1800 });
const axe = process.env.AXE || ['/tmp/axe-i/node_modules/axe-core/axe.min.js', ...(process.env.NODE_PATH ? [path.join(process.env.NODE_PATH, 'axe-core/axe.min.js')] : []), path.join(ROOT, 'node_modules/axe-core/axe.min.js')].find(f => fs.existsSync(f));
if (axe) run('5 accessibility (axe)', 'node', ['scripts/local-test/a11y-sweep.js', ...(quick ? ['--quick'] : [])], { timeout: 1800, env: { AXE: axe } }); else skip('5 accessibility (axe)', 'axe-core not found: npm i --no-save axe-core@4 or set AXE=');
const pw = EXTRA_PW;
if (pw && fs.existsSync(pw) && process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync(process.env.PLAYWRIGHT_BROWSERS_PATH)) { // give the extra folder Chromium too (symlinks, nothing reinstalled)
  for (const e of fs.readdirSync(process.env.PLAYWRIGHT_BROWSERS_PATH)) if (/^(chromium|ffmpeg)/.test(e) && !fs.existsSync(path.join(pw, e))) { try { fs.symlinkSync(path.join(process.env.PLAYWRIGHT_BROWSERS_PATH, e), path.join(pw, e)); } catch (x) {} } }
if (pw && fs.existsSync(pw)) run('5 meeting video in Chromium+WebKit+Firefox', 'node', ['scripts/local-test/cross-video.js'], { timeout: 600, env: { PLAYWRIGHT_BROWSERS_PATH: pw } }); else skip('5 meeting video in WebKit+Firefox', 'set SCB_PW_BROWSERS to a folder with webkit and firefox installed');
run('7 security vulnerability scan', 'node', ['scripts/local-test/security-scan.test.js'], { timeout: 600 });
// Extra layers (scripts/gauntlet-layers): kept out of step 1 so the everyday full check stays fast.
for (const [name, file] of [['11 two users at once', 'two-users.js'], ['12 failure injection', 'failures.js'], ['13 old and broken data', 'old-data.js'], ['14 long session', 'long-session.js'], ['15 speed budget', 'speed.js'], ['16 random clicking', 'monkey.js'], ['17 clock and time zones', 'clock.js'], ['18 Worker bad input', 'worker-attacks.mjs'], ['19 upgrade path', 'upgrade.js']]) run(name, 'node', ['scripts/gauntlet-layers/' + file], { timeout: 900 });
if (pw && fs.existsSync(pw)) run('20 signed-in app in Firefox+WebKit', 'node', ['scripts/gauntlet-layers/engines-app.js'], { timeout: 900, env: { PLAYWRIGHT_BROWSERS_PATH: pw } }); else skip('20 signed-in app in Firefox+WebKit', 'set SCB_PW_BROWSERS to a folder with webkit and firefox installed');
// Real game news sources and what the live server has saved (network, read-only).
if (has('no-live')) skip('21 game news sources', '--no-live'); else run('21 game news sources', 'node', ['scripts/gauntlet-layers/game-sources.mjs'], { timeout: 600, env: { NODE_USE_ENV_PROXY: '1' } });
if (has('no-live')) skip('22 live Worker matches scb/main', '--no-live'); else run('22 live Worker matches scb/main', 'node', ['scripts/gauntlet-layers/worker-live.js'], { timeout: 120 });
if (which('gh')) run('23 open pull requests still merge', 'node', ['scripts/gauntlet-layers/open-prs.js'], { timeout: 600 }); else skip('23 open pull requests still merge', 'gh CLI not available');
// visual diff against production branch
if (which('git')) { const base = path.join(OUT, 'base-checkout'); const w = spawnSync('git', ['worktree', 'add', '--detach', base, 'origin/scb/main'], { cwd: ROOT, encoding: 'utf8' });
  if (w.status === 0) { run('5 visual diff vs scb/main', 'node', ['scripts/local-test/visual-diff.js', base, '.', path.join(OUT, 'visual'), ...(quick ? ['--quick'] : [])], { timeout: 1500 }); const last = rows[rows.length - 1]; const ch = (fs.readFileSync(last.log, 'utf8').match(/^CHANGED/gm) || []).length; if (last.status === 'PASS' && ch) last.detail = ch + ' screen(s) changed (look at ' + path.join(OUT, 'visual') + '). ' + last.detail; spawnSync('git', ['worktree', 'remove', '--force', base], { cwd: ROOT }); }
  else skip('5 visual diff vs scb/main', 'git fetch origin scb/main first (' + (w.stderr || '').trim().slice(0, 60) + ')'); }
if (has('no-live')) skip('6 live site', '--no-live'); else run('6 live site (logged out)', 'node', ['scripts/local-test/live-check.js'], { timeout: 600, okRe: /all passed/ });
if (has('no-live')) skip('6 live exposure (internal files not served)', '--no-live'); else run('6 live exposure (internal files not served)', 'node', ['scripts/local-test/exposure-live.js'], { timeout: 300, okRe: /all passed/ });
if (has('no-remote') || has('no-live')) { skip('4b real LiveKit media (GitHub runner)', 'skipped by flag'); skip('6 logged-in live check (GitHub runner)', 'skipped by flag'); }
else if (!which('gh')) { skip('4b real LiveKit media (GitHub runner)', 'gh CLI not available'); skip('6 logged-in live check (GitHub runner)', 'gh CLI not available'); }
else { run('4b real LiveKit media (GitHub runner)', 'node', ['scripts/remote-check.js', 'livekit-check.yml'], { timeout: 1200 }); run('6 logged-in live check (GitHub runner)', 'node', ['scripts/remote-check.js', 'live-login-check.yml'], { timeout: 1200 }); }

console.log('\nGAUNTLET  logs in ' + OUT + '\n'); const w = Math.max(...rows.map(r => r.name.length));
for (const r of rows) console.log(r.status.padEnd(5) + ' ' + r.name.padEnd(w) + '  ' + (r.secs ? r.secs + 's  ' : '      ') + r.detail);
const f = rows.filter(r => r.status === 'FAIL' || r.status === 'FLAKY').length, s = rows.filter(r => r.status === 'SKIP').length;
console.log('\n' + (f ? f + ' STEP(S) FAILED OR FLAKY' : 'ALL RUN STEPS PASSED') + (s ? ' · ' + s + ' skipped (not counted as passed)' : ''));
console.log('Still never automatic: real Google sign-in, real email delivery, real iPhone/Android camera hardware, a physical phone.');
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(rows, null, 1));
process.exit(f ? 1 : 0);
