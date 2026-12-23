// Builds DATABASE_RULES_CANDIDATE_SIGNUPLOCK.json: DATABASE_RULES_CANDIDATE_NOEMAIL.json without the
// two old sign-up exceptions. Sign-up goes through the Worker (POST /signup/bootstrap), so no app
// session needs to create a record for a number that is not its own. The one other creator is a
// parent making a child profile: a real (not anonymous) session, record first with childOf = the
// parent's number, then the child's password in the owner-only record.
// Not published - needs Steve's console paste, after one real sign-up has worked on the live site.
// Run: node scripts/build-candidate-signuplock-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_NOEMAIL.json'),'utf8'));
function swap(node,from,to){
  if(node['.write'].split(from).length!==2) throw new Error('rule changed, update this script: '+from);
  node['.write']=node['.write'].replace(from,()=>to);
}
// childOf is type-checked first: adding '' to a missing value is a rule error, which refuses the whole write.
const CUSTOM="auth.token.firebase.sign_in_provider == 'custom'";
swap(base.rules.users.$uid,
  "(!data.exists() && !newData.child('adminAccess').exists())",
  "(!data.exists() && !newData.child('adminAccess').exists() && "+CUSTOM+" && newData.child('childOf').isNumber() && newData.child('childOf').val() + '' == auth.token.number)");
swap(base.rules.users_private.$uid,
  "(!data.exists() && newData.child('pwd').isString()",
  "(!data.exists() && "+CUSTOM+" && root.child('users').child($uid).child('childOf').isNumber() && root.child('users').child($uid).child('childOf').val() + '' == auth.token.number && newData.child('pwd').isString()");
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_SIGNUPLOCK.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_SIGNUPLOCK.json');
