// Builds DATABASE_RULES_CANDIDATE_NOANON.json: the admin-escalation candidate
// (DATABASE_RULES_CANDIDATE_ADMIN.json) with ONE more change: reads on a set of
// nodes that today say only "(auth != null)" now also require a real account
// (auth.token.firebase.sign_in_provider == 'custom'), not the bare anonymous
// session every visitor gets for free.
//
// Found Dec 21 2026 (security audit): confirmed in the emulator, against this
// exact rule text with fake data, that a plain anonymous session — no sign-up,
// no account — can read every DM and group message (conversations), every call's
// signalling data (calls), and the admin audit log and feedback (admin_site,
// feedback), among others.
//
// `users` and `admin_site` are deliberately left OUT of this list, even though
// they have the same bare "(auth != null)" shape, because the app genuinely
// needs an anonymous session to read them: sign-up checks whether a number is
// free before the account (and its custom token) exists (getUsers() in
// js/core/data.js, called from js/auth/account.js while still anonymous), and
// the site-update banner (checkForSiteUpdate() in js/admin/panel.js) reads
// admin_site/html + admin_site/note for every visitor, signed up or not — see
// DATABASE_RULES_PLAN.md's "Still open" note. Scoping those two down needs a
// bigger change (moving the number check server-side, splitting admin_site's
// public fields from its admin-only ones) that is a separate, later step.
//
// Every node this DOES touch (conversations, calls, voice, races,
// syntax_meetings, feedback, invites, leaderboards, presence, user_stats,
// read_receipts, updates) is only ever read by the app after a real sign-up —
// confirmed by grepping every ref() call against each node name — so this closes
// the anonymous-read hole with no effect on any real feature.
//
// This does NOT scope conversations down to members-only (that's the bigger,
// migration-dependent DATABASE_RULES_CANDIDATE_CONVO.json, which needs the
// convo_index flag and a memberSet backfill first) — it only stops someone who
// never signed up at all from reading it. The two candidates are independent and
// compose: CONVO's own change narrows conversations further once it's ready.
//
// Not published — needs Steve's "do it" and a console paste.
// Test: node scripts/local-test/rules-candidate-noanon.test.js
// Run: node scripts/build-candidate-noanon-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_ADMIN.json'),'utf8'));
const CUSTOM="auth.token.firebase.sign_in_provider == 'custom'";
const NODES=['conversations','calls','voice','races','syntax_meetings','feedback','invites','leaderboards','presence','user_stats','read_receipts','updates'];
const SUFFIX="&& (auth != null)";
for(const n of NODES){
  const node=base.rules[n];
  if(!node || typeof node['.read']!=='string') throw new Error('node shape changed, no string .read: '+n);
  const cur=node['.read'];
  if(!cur.endsWith(SUFFIX)) throw new Error('unexpected read rule shape for '+n+' (base rules changed shape, update this script): '+cur);
  node['.read']=cur.slice(0,-SUFFIX.length)+"&& (auth != null && "+CUSTOM+")";
}
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_NOANON.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_NOANON.json');
