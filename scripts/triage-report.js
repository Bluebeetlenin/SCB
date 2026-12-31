// Phase 1 of the automatic loop: gathers what is wrong or waiting into ONE ranked report.
// Read-only. Uses the workflow's own GITHUB_TOKEN and public GET requests: no extra secret.
// Run: GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/triage-report.js [siteUrl] [workerUrl]
// It does NOT read user feedback or any live data (that needs the owner's approval first).
'use strict';
const { findStalled } = require('./stalled-issues.js');

const REPORT_TITLE = 'Triage report';
const RANK = { high: 0, medium: 1, low: 2 };
const lbl = i => (i.labels || []).map(l => l.name || l);
const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').replace(/[<>`]/g, '').slice(0, 120);

// Pure: turn raw facts into findings { severity, who, text }.
// who: 'auto' (safe to do automatically), 'owner' (needs Steve), 'check' (needs a look).
function buildFindings(f, now) {
  f = f || {};
  const out = [];
  const add = (severity, who, text) => out.push({ severity, who, text });
  // Latest run of each workflow on the default branch; a red one is a problem.
  const seen = new Set();
  for (const r of f.runs || []) {
    if (!r || seen.has(r.name)) continue;
    seen.add(r.name);
    if (r.conclusion === 'failure' || r.conclusion === 'timed_out') add('high', 'auto', 'Workflow "' + clean(r.name) + '" failed on its latest run.');
  }
  // Open pull requests whose checks are red.
  for (const p of f.prs || []) if (p && p.failing) add('medium', 'auto', 'PR #' + p.number + ' has failing checks: ' + clean(p.title));
  // Live site facts.
  const live = f.live || {};
  if (live.reachable === false) add('high', 'check', 'The live site did not answer.');
  if (live.reachable && live.stale && live.stale.length) add('medium', 'check', 'Live file versions differ from the repo (' + live.stale.slice(0, 3).join(', ') + '). A deploy may be pending.');
  if (live.health === false) add('high', 'check', 'The Worker /health did not answer.');
  if (live.health && live.health.blacklistV2 === true) add('medium', 'owner', 'Worker ban matching v2 is on, but the notes say it needs the owner\'s "do it". Confirm it is intended.');
  if (live.health && live.health.serviceAccount === false) add('high', 'owner', 'The Worker reports no service account configured.');
  // Issues by risk label.
  for (const i of f.issues || []) {
    if (!i || i.pull_request || i.title === REPORT_TITLE || i.title === 'Stalled work') continue;
    const l = lbl(i);
    if (l.includes('hold')) continue;
    if (l.includes('needs-owner-ok')) add('medium', 'owner', 'Issue #' + i.number + ' waits for the owner\'s "do it": ' + clean(i.title));
    else if (l.includes('auto-ok')) add('low', 'auto', 'Issue #' + i.number + ' is low risk and ready to build: ' + clean(i.title));
    else if (l.includes('design')) add('low', 'check', 'Issue #' + i.number + ' needs a design first: ' + clean(i.title));
    else add('low', 'check', 'Issue #' + i.number + ' has no risk label yet: ' + clean(i.title));
  }
  const stalled = findStalled(f.issues || [], now, 7);
  if (stalled.length) add('low', 'check', stalled.length + ' open issue' + (stalled.length === 1 ? ' is' : 's are') + ' idle for 7+ days.');
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

// Pure: the markdown report.
function formatReport(findings, partial) {
  const head = ['Triage report (read-only)', ''];
  if (!findings.length) return head.concat(['Nothing needs attention.']).concat(partial.length ? ['', 'Not checked: ' + partial.join('; ')] : []).join('\n');
  const who = { auto: 'Safe to do automatically', owner: 'Needs the owner', check: 'Needs a look' };
  const lines = head.concat([findings.length + ' item' + (findings.length === 1 ? '' : 's') + ', most urgent first:', '']);
  for (const x of findings) lines.push('- **' + x.severity + '** · ' + who[x.who] + ' · ' + x.text);
  lines.push('', 'Not checked here: user feedback and any live data (needs the owner\'s approval first)' + (partial.length ? '; also: ' + partial.join('; ') : '') + '.');
  return lines.join('\n');
}

async function getJson(url, headers, fetchImpl) {
  const res = await fetchImpl(url, { headers });
  if (res.status === 403 || res.status === 429) throw new Error('rate limit or permission problem (HTTP ' + res.status + ')');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// Gathers facts. Each source fails on its own and is listed under "not checked".
async function gather(repo, token, site, worker, fetchImpl) {
  const gh = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' };
  const base = 'https://api.github.com/repos/' + repo;
  const f = { runs: [], prs: [], issues: [], live: {} }, partial = [];
  try { f.runs = (await getJson(base + '/actions/runs?branch=scb/main&per_page=50', gh, fetchImpl)).workflow_runs || []; } catch (e) { partial.push('workflow runs (' + e.message + ')'); }
  try { f.issues = await getJson(base + '/issues?state=open&sort=updated&direction=asc&per_page=100', gh, fetchImpl); } catch (e) { partial.push('issues (' + e.message + ')'); }
  try {
    const prs = await getJson(base + '/pulls?state=open&per_page=30', gh, fetchImpl);
    for (const p of prs) {
      const cr = await getJson(base + '/commits/' + p.head.sha + '/check-runs?per_page=50', gh, fetchImpl);
      const bad = (cr.check_runs || []).filter(c => c.conclusion === 'failure' && !/pr checks/i.test(c.name)).length;
      f.prs.push({ number: p.number, title: p.title, failing: bad > 0 });
    }
  } catch (e) { partial.push('pull requests (' + e.message + ')'); }
  if (site) {
    try { const r = await fetchImpl(site.replace(/\/$/, '') + '/SoCloudyBro.html', { headers: { 'Cache-Control': 'no-cache' } }); f.live.reachable = r.ok; } catch (e) { f.live.reachable = false; }
  }
  if (worker) {
    try { const r = await fetchImpl(worker.replace(/\/$/, '') + '/health'); f.live.health = r.ok ? await r.json() : false; } catch (e) { f.live.health = false; }
  }
  return { facts: f, partial };
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;
  if (!repo || !token) { console.log('GITHUB_REPOSITORY or GITHUB_TOKEN is not set, so there is nothing to check.'); return; }
  const site = process.argv[2] || 'https://socloudybro.vercel.app';
  const worker = process.argv[3] || 'https://socloudybro-firebase-rules.steveemil7.workers.dev';
  const { facts, partial } = await gather(repo, token, site, worker, fetch);
  console.log(formatReport(buildFindings(facts, Date.now()), partial));
}

module.exports = { buildFindings, formatReport, gather, REPORT_TITLE };
if (require.main === module) main().catch(e => { console.error('triage-report failed: ' + e.message); process.exit(1); });
