// Builds DATABASE_RULES_CANDIDATE_PARENT.json: DATABASE_RULES_CANDIDATE_NOEMAIL.json plus one rule so
// a parent can turn a child's restrictions on and off, and a child profile cannot lift its own. The account write rule only lets a person save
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
// A profile a parent made (it has childOf) may save its own account, but not change childOf, its
// restrictions, or linkedParent (which would hand the switches to another account it holds). A new
// restriction switch must be added here as well as to RESTRICTION_DEFS. Accounts that linked a parent
// themselves are not covered: they unlink with a PIN that only the browser checks.
const same=p=>"newData.child('"+p.split('/').join("').child('")+"').val() == data.child('"+p.split('/').join("').child('")+"').val()";
const kept=['childOf','linkedParent','restrictions/noDm','restrictions/noCalls','restrictions/noGroups','restrictions/noVoice'].map(same).join(' && ');
const OWN='(auth.token.number == $uid && ';
if(user['.write'].split(OWN).length!==2) throw new Error('own-record rule changed, update this script');
user['.write']=user['.write'].replace(OWN,()=>OWN+"(!data.child('childOf').isNumber() || ("+kept+")) && ");
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_PARENT.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_PARENT.json');
