// Nightly check: finds Linear issues that are open but have not changed for N days.
// Read-only. Needs LINEAR_API_KEY (a GitHub repo secret). Without it, it says so and exits 0.
// Run: node scripts/linear-stalled.js [days]   (default 7)
'use strict';

const DAY = 86400000;

// Pure: pick the stalled issues from a list and sort the oldest first.
function findStalled(issues, now, days) {
  const cutoff = now - days * DAY;
  return (issues || [])
    .filter(i => i && i.updatedAt && Date.parse(i.updatedAt) < cutoff)
    .map(i => ({ ...i, idleDays: Math.floor((now - Date.parse(i.updatedAt)) / DAY) }))
    .sort((a, b) => b.idleDays - a.idleDays);
}

// Pure: the report text (markdown).
function formatReport(stalled, days, truncated) {
  if (!stalled.length) return 'No stalled work: nothing open has been idle for ' + days + ' days or more.';
  const lines = ['Open issues with no activity for ' + days + ' days or more (' + stalled.length + (truncated ? '+' : '') + '):', ''];
  for (const i of stalled) {
    const who = i.assignee && i.assignee.name ? i.assignee.name : 'unassigned';
    const st = i.state && i.state.name ? i.state.name : 'open';
    lines.push('- [' + i.identifier + '](' + i.url + ') ' + String(i.title || '').replace(/[\r\n]+/g, ' ') + ' (' + st + ', ' + who + ', idle ' + i.idleDays + ' days)');
  }
  if (truncated) lines.push('', 'More issues exist than were fetched. Showing the first page only.');
  return lines.join('\n');
}

async function fetchOpenIssues(key, cutoffIso, fetchImpl) {
  const query = 'query($cutoff: DateTimeOrDuration!){ issues(first: 100, filter:{ state:{ type:{ in:["unstarted","started"] } }, updatedAt:{ lt:$cutoff } }){ pageInfo{ hasNextPage } nodes{ identifier title url updatedAt state{ name } assignee{ name } } } }';
  const res = await fetchImpl('https://api.linear.app/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: key },
    body: JSON.stringify({ query, variables: { cutoff: cutoffIso } })
  });
  if (res.status === 429) throw new Error('Linear rate limit reached (HTTP 429). Try again later.');
  if (!res.ok) throw new Error('Linear API answered HTTP ' + res.status);
  const body = await res.json();
  if (body.errors && body.errors.length) throw new Error('Linear API error: ' + body.errors[0].message);
  const d = body.data.issues;
  return { issues: d.nodes, truncated: !!d.pageInfo.hasNextPage };
}

async function main() {
  const days = Math.max(1, parseInt(process.argv[2] || '7', 10) || 7);
  const key = process.env.LINEAR_API_KEY;
  if (!key) {
    console.log('LINEAR_API_KEY is not set, so there is nothing to check. Add it as a GitHub repo secret to turn this on.');
    return;
  }
  const now = Date.now();
  const { issues, truncated } = await fetchOpenIssues(key, new Date(now - days * DAY).toISOString(), fetch);
  const stalled = findStalled(issues, now, days);
  console.log(formatReport(stalled, days, truncated));
}

module.exports = { findStalled, formatReport, fetchOpenIssues };
if (require.main === module) main().catch(e => { console.error('linear-stalled failed: ' + e.message); process.exit(1); });
