// Tests the read-only triage report. Run: node scripts/local-test/triage-report.test.js
const { buildFindings, formatReport, gather } = require('../triage-report.js');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const now = Date.parse('2026-12-15T00:00:00Z'), old = new Date(now - 20 * 86400000).toISOString(), fresh = new Date(now - 86400000).toISOString();
const I = (n, labels, extra = {}) => ({ number: n, title: 'T' + n, updated_at: fresh, labels: labels.map(name => ({ name })), ...extra });

(async () => {
  console.log('ranking');
  const f = buildFindings({
    runs: [{ name: 'Deploy', conclusion: 'failure' }, { name: 'Deploy', conclusion: 'success' }, { name: 'Ok', conclusion: 'success' }],
    prs: [{ number: 5, title: 'x', failing: true }],
    issues: [I(1, ['auto-ok']), I(2, ['needs-owner-ok']), I(3, ['hold']), I(4, []), I(6, ['design']), I(7, [], { updated_at: old })],
    live: { reachable: true, stale: ['js/a.js'], health: { blacklistV2: true, serviceAccount: true } }
  }, now);
  ok(f[0].severity === 'high' && /Deploy/.test(f[0].text), 'a red workflow comes first');
  ok(f.filter(x => /Deploy/.test(x.text)).length === 1, 'only the latest run per workflow counts');
  ok(f.some(x => x.who === 'owner' && /#2/.test(x.text)) && f.some(x => x.who === 'claude' && /#1 /.test(x.text)), 'owner and claude items are split by label');
  ok(!f.some(x => /#3 /.test(x.text)), 'issues on hold are skipped');
  ok(f.some(x => /no risk label/.test(x.text)) && f.some(x => /needs a v0 design/.test(x.text)), 'unlabelled and design issues are called out');
  ok(f.some(x => /idle for 7/.test(x.text)), 'stalled issues are counted');
  ok(f.some(x => /ban matching v2/.test(x.text) && x.who === 'owner'), 'ban matching v2 on is flagged for the owner');
  ok(f.some(x => /PR #5/.test(x.text)), 'a pull request with failing checks is listed');
  const order = f.map(x => ({ high: 0, medium: 1, low: 2 }[x.severity]));
  ok(order.every((v, i) => i === 0 || order[i - 1] <= v), 'sorted most urgent first');
  ok(buildFindings(null, now).length === 0 && buildFindings({ issues: [null, {}] }, now).length >= 0, 'empty and malformed input is safe');
  ok(buildFindings({ live: { reachable: false, health: false } }, now).filter(x => x.severity === 'high').length === 2, 'live site and Worker outages are high');

  console.log('report text');
  const t = formatReport(f, []);
  ok(/Triage report/.test(t) && /Not checked here: user feedback/.test(t), 'says feedback and live data are not read');
  ok(/Nothing needs attention/.test(formatReport([], [])), 'says so when all is calm');
  ok(!/[<>`]/.test(formatReport(buildFindings({ issues: [I(9, ['auto-ok'], { title: 'a <b>x</b>\n`c`' })] }, now), [])), 'titles are cleaned');
  ok(/runs \(HTTP 500\)/.test(formatReport([], ['runs (HTTP 500)'])), 'failed sources are listed as not checked');

  console.log('gathering is read-only and survives failures');
  const calls = [];
  const fake = async (url, opt) => {
    calls.push({ url, opt });
    if (/actions\/runs/.test(url)) return { ok: false, status: 500 };
    if (/\/pulls\?/.test(url)) return { ok: true, status: 200, json: async () => [{ number: 3, title: 'p', head: { sha: 'abc' } }] };
    if (/check-runs/.test(url)) return { ok: true, status: 200, json: async () => ({ check_runs: [{ name: 'csp', conclusion: 'failure' }, { name: 'PR checks', conclusion: 'failure' }] }) };
    if (/\/issues\?/.test(url)) return { ok: true, status: 200, json: async () => [I(1, ['auto-ok'])] };
    if (/health/.test(url)) return { ok: true, status: 200, json: async () => ({ ok: true }) };
    return { ok: true, status: 200 };
  };
  const g = await gather('o/r', 'TOK', 'https://site.test', 'https://w.test', fake);
  ok(g.partial.length === 1 && /workflow runs/.test(g.partial[0]), 'one failing source is reported, the rest still run');
  ok(g.facts.prs[0].failing === true && g.facts.issues.length === 1 && g.facts.live.reachable === true, 'pull requests, issues and live facts are collected');
  ok(calls.every(c => !(c.opt && c.opt.method && c.opt.method !== 'GET')), 'only GET requests are made');
  ok(!calls.some(c => /feedback|firebaseio|firebasedatabase/.test(c.url)), 'no feedback or database URL is touched');
  ok(!JSON.stringify(g.facts).includes('TOK'), 'the token never appears in the facts');
  console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
