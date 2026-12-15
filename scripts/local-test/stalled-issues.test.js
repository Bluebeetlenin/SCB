// Tests the nightly stalled-issues check. Run: node scripts/local-test/stalled-issues.test.js
const { findStalled, formatReport, fetchOpenIssues } = require('../stalled-issues.js');
const { spawnSync } = require('child_process');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const DAY = 86400000, now = Date.parse('2026-12-14T00:00:00Z');
const iso = d => new Date(now - d * DAY).toISOString();
const mk = (n, d, extra = {}) => ({ number: n, title: 'Task ' + n, updated_at: iso(d), labels: [], assignee: { login: 'sam' }, ...extra });

(async () => {
  console.log('picking stalled issues');
  let s = findStalled([mk(1, 2), mk(2, 9), mk(3, 30), mk(4, 7)], now, 7);
  ok(s.map(i => i.number).join() === '3,2', 'only issues idle more than 7 days, oldest first');
  ok(s[0].idleDays === 30, 'idle days are counted');
  ok(findStalled([mk(5, 20, { pull_request: {} })], now, 7).length === 0, 'pull requests are skipped');
  ok(findStalled([mk(6, 20, { labels: [{ name: 'hold' }] })], now, 7).length === 0, 'issues labelled hold are skipped');
  ok(findStalled([mk(7, 20, { title: 'Stalled work' })], now, 7).length === 0, 'the report issue never reports itself');
  ok(findStalled(null, now, 7).length === 0 && findStalled([{ number: 8 }], now, 7).length === 0, 'empty and malformed input is safe');

  console.log('report text');
  ok(/No stalled work/.test(formatReport([], 7, false)), 'says so when nothing is stalled');
  const r = formatReport(findStalled([mk(3, 30, { assignee: null, title: 'Line one\nline two' })], now, 7), 7, true);
  ok(/unassigned/.test(r) && !/line one\nline two/i.test(r), 'unassigned shown, newlines in titles removed');
  ok(/More issues exist/.test(r), 'warns when the page was cut off');
  ok(/@sam/.test(formatReport(findStalled([mk(3, 30, { assignee: { login: 'sam<x>' } })], now, 7), 7, false)) && !/</.test(formatReport(findStalled([mk(3, 30, { assignee: { login: 'sam<x>' } })], now, 7), 7, false)), 'assignee names are cleaned');

  console.log('GitHub request');
  let seen;
  const fake = async (url, opt) => { seen = { url, opt }; return { ok: true, status: 200, json: async () => [mk(9, 20)] }; };
  const out = await fetchOpenIssues('o/r', 'TOK', fake);
  ok(/api\.github\.com\/repos\/o\/r\/issues\?state=open/.test(seen.url) && !seen.opt.method, 'read-only GET of open issues');
  ok(seen.opt.headers.Authorization === 'Bearer TOK', 'sends the token as a Bearer header');
  ok(out.issues.length === 1 && out.truncated === false, 'returns the issues');
  let err = ''; try { await fetchOpenIssues('o/r', 'T', async () => ({ ok: false, status: 403 })); } catch (e) { err = e.message; }
  ok(/rate limit|permission/i.test(err), 'a 403 gives a clear message');

  console.log('no token');
  const env = { ...process.env }; delete env.GITHUB_TOKEN; delete env.GITHUB_REPOSITORY;
  const p = spawnSync('node', [__dirname + '/../stalled-issues.js'], { env, encoding: 'utf8' });
  ok(p.status === 0 && /not set/.test(p.stdout), 'without a token it explains and exits 0');

  console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
