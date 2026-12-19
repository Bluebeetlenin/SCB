// Builds DATABASE_RULES_CANDIDATE_READS.json: the published rules (live + lockdown) with ONE change:
// reports, blacklist and spam_flags can be read by admins only (today any signed-in session can).
// Not published. Publishing needs Steve's "do it" and a console paste.
// Run: node scripts/build-candidate-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json'),'utf8'));
const adminRead=base.rules.errors['.read']; // lockdown check + owner or non-expired adminAccess
for(const n of ['reports','blacklist','spam_flags']) base.rules[n]['.read']=adminRead;
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_READS.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_READS.json');
