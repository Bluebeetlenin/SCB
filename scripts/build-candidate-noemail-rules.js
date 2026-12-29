// Builds DATABASE_RULES_CANDIDATE_NOEMAIL.json: DATABASE_RULES_CANDIDATE_NOANON.json (which already
// holds the admin fix) plus step 4 of EMAIL_DOB_PLAN.md: no app can add or change `email` or
// `birthdate` on the shared users/<n> record. Blank ('') is still allowed (account deletion, child
// profiles), and so is leaving an old value as it is. The Worker is not affected by rules.
// Not published - needs Steve's console paste, after the app change that goes with it is live.
// Run: node scripts/build-candidate-noemail-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_NOANON.json'),'utf8'));
for(const f of ['email','birthdate']){
  if(base.rules.users.$uid[f]) throw new Error('users/$uid/'+f+' already has a rule, update this script');
  base.rules.users.$uid[f]={'.validate':"newData.val() == '' || newData.val() == data.val()"};
}
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_NOEMAIL.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_NOEMAIL.json');
