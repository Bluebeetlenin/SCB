// Builds DATABASE_RULES_CANDIDATE_CONVO.json: the current admin-reads candidate
// (DATABASE_RULES_CANDIDATE_READS.json) with ONE more change: conversations/.read
// moves from the whole tree (any signed-in session reads every chat) to per-chat,
// mirroring the membership check the write rule already uses (memberSet, or no
// memberSet yet for an un-backfilled chat). This is what closes the whole-tree
// conversations read flagged Dec 21 2026 in CLAUDE.md. Needs the convo_index flag
// on and memberSet backfilled first (see DATABASE_RULES_PLAN.md) — publishing
// this before that would just break chat loading for everyone. Not published.
// Publishing needs Steve's "do it" and a console paste.
// Run: node scripts/build-candidate-convo-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_READS.json'),'utf8'));
const conv=base.rules.conversations;
const writeRule=conv.$convoId['.write'];
// The write rule's own membership clause, lifted out of its bigger OR chain:
// "no memberSet yet" OR "I'm in memberSet" OR owner OR non-expired admin. Reads
// only ever see `data` (no `newData`), so this reuses exactly that half of it.
const membership="(!data.child('memberSet').exists() || data.child('memberSet').child(auth.token.number).exists() || auth.token.number == '2015' || (root.child('users').child(auth.token.number).child('adminAccess').exists() && (!root.child('users').child(auth.token.number).child('adminAccess').child('expiresAt').exists() || root.child('users').child(auth.token.number).child('adminAccess').child('expiresAt').val() > now)))";
const lockdown="(root.child('lockdown').child('active').val() != true || (auth != null && auth.token.number == '2015'))";
delete conv['.read'];
conv.$convoId['.read']=`${lockdown} && (auth != null && auth.token.firebase.sign_in_provider == 'custom' && ${membership})`;
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_CONVO.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_CONVO.json');
