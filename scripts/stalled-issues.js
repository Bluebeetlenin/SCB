// Nightly check: finds open GitHub issues that have not changed for N days.
// Read-only. Uses the workflow's own GITHUB_TOKEN, so there is no extra secret.
// Run: GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/stalled-issues.js [days]   (default 7)
'use strict';

const DAY = 86400000;
const REPORT_TITLE = 'Stalled work';

// Pure: pick stalled issues (not pull requests, not the report itself, not on hold), oldest first.
function findStalled(issues, now, days) {
  const cutoff = now - days * DAY;
  return (issues || [])
    .filter(i => i && i.updated_at && !i.pull_request && i.title !== REPORT_TITLE
      && !(i.labels || []).some(l => (l.name || l) === 'hold')
      && Date.parse(i.updated_at) < cutoff)
    .map(i => ({ ...i, idleDays: Math.floor((now - Date.parse(i.updated_at)) / DAY) }))
    .sort((a, b) => b.idleDays - a.idleDays);
}

// Pure: the report text (markdown).
function formatReport(stalled, days, truncated) {
  if (!stalled.length) return 'No stalled work: nothing open has been idle for ' + days + ' days or more.';
  const lines = ['Open issues with no activity for ' + days + ' days or more (' + stalled.length + (truncated ? '+' : '') + '):', ''];
  for (const i of stalled) {
    const who = i.assignee && i.assignee.login ? '@' + i.assignee.login.replace(/[^A-Za-z0-9-]/g, '') : 'unassigned';
    lines.push('- #' + i.number + ' ' + String(i.title || '').replace(/[\r\n]+/g, ' ') + ' (' + who + ', idle ' + i.idleDays + ' days)');
  }
  if (truncated) lines.push('', 'More issues exist than were fetched. Showing the first page only.');
  return lines.join('\n');
}

async function fetchOpenIssues(repo, token, fetchImpl) {
  const res = await fetchImpl('https://api.github.com/repos/' + repo + '/issues?state=open&sort=updated&direction=asc&per_page=100', {
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' }
  });
  if (res.status === 403 || res.status === 429) throw new Error('GitHub rate limit or permission problem (HTTP ' + res.status + ').');
  if (!res.ok) throw new Error('GitHub API answered HTTP ' + res.status);
  const issues = await res.json();
  return { issues, truncated: issues.length >= 100 };
}

async function main() {
  const days = Math.max(1, parseInt(process.argv[2] || '7', 10) || 7);
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;
  if (!repo || !token) { console.log('GITHUB_REPOSITORY or GITHUB_TOKEN is not set, so there is nothing to check.'); return; }
  const { issues, truncated } = await fetchOpenIssues(repo, token, fetch);
  console.log(formatReport(findStalled(issues, Date.now(), days), days, truncated));
}

module.exports = { findStalled, formatReport, fetchOpenIssues, REPORT_TITLE };
if (require.main === module) main().catch(e => { console.error('stalled-issues failed: ' + e.message); process.exit(1); });
