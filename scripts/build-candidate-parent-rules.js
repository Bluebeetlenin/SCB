// Builds DATABASE_RULES_CANDIDATE_PARENT.json: DATABASE_RULES_CANDIDATE_NOEMAIL.json plus one rule so
// a parent can turn a child's restrictions on and off. The account write rule only lets a person save
// their own record, so parents were refused. The new rule opens `restrictions` and nothing else, to
// the account named in the child's `childOf` or `linkedParent`. Only on/off values are accepted.
// Not published - needs Steve's console paste.
// Run: node scripts/build-candidate-parent-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_NOEMAIL.json'),'utf8'));
const user=base.rules.users.$uid;
if(user.restrictions) throw new Error('users/$uid/restrictions already has a rule, update this script');
// Same lockdown guard as every other write: taken from the parentNumber rule so the two cannot differ.
const at=user.parentNumber['.write'].indexOf(' && (auth != null');
if(at<0) throw new Error('lockdown guard not found, update this script');
const guard=user.parentNumber['.write'].slice(0,at);
// Type-checked first: adding '' to a missing value is a rule error, which refuses the whole write.
const is=f=>"(root.child('users').child($uid).child('"+f+"').isNumber() && root.child('users').child($uid).child('"+f+"').val() + '' == auth.token.number)";
user.restrictions={
  '.write':guard+" && (auth != null && auth.token.firebase.sign_in_provider == 'custom' && ("+is('childOf')+" || "+is('linkedParent')+"))",
  '$flag':{'.validate':'newData.isBoolean()'}
};
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_PARENT.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_PARENT.json');
