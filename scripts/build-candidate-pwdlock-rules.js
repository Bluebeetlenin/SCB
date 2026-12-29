// Builds DATABASE_RULES_CANDIDATE_PWDLOCK.json: DATABASE_RULES_CANDIDATE_SIGNUPLOCK.json plus step 4
// of PASSWORD_HASH_PLAN.md: no app can add or change `pwd` on the shared users/<n> record. Blank ('')
// and removing it are still allowed, and so is leaving an old value as it is. The Worker is not
// affected by rules, so `migrate pwd restore` still works.
// Not published - needs Steve's console paste, ONLY after `migrate pwd strip` has left no shared hash
// (until then, changing an old password would be refused).
// Run: node scripts/build-candidate-pwdlock-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_SIGNUPLOCK.json'),'utf8'));
if(base.rules.users.$uid.pwd) throw new Error('users/$uid/pwd already has a rule, update this script');
base.rules.users.$uid.pwd={'.validate':"newData.val() == '' || newData.val() == data.val()"};
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_PWDLOCK.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_PWDLOCK.json');
