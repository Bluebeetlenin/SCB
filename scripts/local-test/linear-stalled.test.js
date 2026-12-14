// Tests the nightly stalled-work check. Run: node scripts/local-test/linear-stalled.test.js
const { findStalled, formatReport, fetchOpenIssues } = require('../linear-stalled.js');
const { spawnSync } = require('child_process');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const DAY = 86400000, now = Date.parse('2026-12-14T00:00:00Z');
const iso = d => new Date(now - d * DAY).toISOString();
const mk = (id, d, extra = {}) => ({ identifier: id, title: 'Task ' + id, url: 'https://linear.app/x/' + id, updatedAt: iso(d), state: { name: 'In Progress' }, assignee: { name: 'Sam' }, ...extra });

(async () => {
  console.log('picking stalled issues');
  let s = findStalled([mk('A-1', 2), mk('A-2', 9), mk('A-3', 30), mk('A-4', 7)], now, 7);
  ok(s.map(i => i.identifier).join() === 'A-3,A-2', 'only issues idle more than 7 days, oldest first');
  ok(s[0].idleDays === 30, 'idle days are counted');
  ok(findStalled(null, now, 7).length === 0 && findStalled([{ identifier: 'X' }], now, 7).length === 0, 'empty and malformed input is safe');

  console.log('report text');
  ok(/No stalled work/.test(formatReport([], 7, false)), 'says so when nothing is stalled');
  const r = formatReport(findStalled([mk('A-3', 30, { assignee: null, title: 'Line one\nline two' })], now, 7), 7, true);
  ok(/unassigned/.test(r) && !/line one\nline two/i.test(r), 'unassigned shown, newlines in titles removed');
  ok(/More issues exist/.test(r), 'warns when the page was cut off');

  console.log('Linear request');
  let seen;
  const fake = async (url, opt) => { seen = { url, opt }; return { ok: true, status: 200, json: async () => ({ data: { issues: { pageInfo: { hasNextPage: false }, nodes: [mk('B-1', 20)] } } }) }; };
  const out = await fetchOpenIssues('KEY123', iso(7), fake);
  ok(seen.url === 'https://api.linear.app/graphql' && seen.opt.headers.Authorization === 'KEY123', 'sends the key as the Authorization header to Linear');
  ok(!/mutation/i.test(seen.opt.body), 'read-only: no mutation in the query');
  ok(out.issues.length === 1 && out.truncated === false, 'returns the issues');
  let err = ''; try { await fetchOpenIssues('K', iso(7), async () => ({ ok: false, status: 429 })); } catch (e) { err = e.message; }
  ok(/rate limit/i.test(err), 'a 429 gives a clear message');
  err = ''; try { await fetchOpenIssues('K', iso(7), async () => ({ ok: true, status: 200, json: async () => ({ errors: [{ message: 'bad' }] }) })); } catch (e) { err = e.message; }
  ok(/bad/.test(err), 'API errors are reported');

  console.log('no key');
  const env = { ...process.env }; delete env.LINEAR_API_KEY;
  const p = spawnSync('node', [__dirname + '/../linear-stalled.js'], { env, encoding: 'utf8' });
  ok(p.status === 0 && /not set/.test(p.stdout), 'without the secret it explains and exits 0 (workflow stays green)');

  console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
