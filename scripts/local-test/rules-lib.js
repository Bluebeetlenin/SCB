// Builds the database rules for the emulator tests and for the proposed file.
// mode: 'current' (today's canonical rules), 'draft' (step-3 draft as written), 'strict' (draft without the node-level conversations .write, plus presence/read_receipts/reactions admin-read).
const fs=require('fs'), path=require('path'), vm=require('vm');
function buildRules(mode){
  const src=fs.readFileSync(path.join(__dirname,'../../js/admin/tools.js'),'utf8');
  const a=src.indexOf('const SCB_CANONICAL_RULES = {'), b=src.indexOf('\n};',a)+3;
  const rules=vm.runInNewContext('('+src.slice(a,b).replace('const SCB_CANONICAL_RULES =','').replace(/;\s*$/,'')+')');
  const R=rules.rules, STRICT=mode==='strict', CURRENT=mode==='current';
  if(!CURRENT){
  const adminRead=R.errors['.read'];
  delete R.conversations['.read'];
  if(STRICT) delete R.conversations['.write']; else R.conversations['.write']="auth != null && auth.token.firebase.sign_in_provider == 'custom'";
  R.conversations.$convoId['.read']="auth.token.firebase.sign_in_provider == 'custom' && data.child('memberSet').child(auth.token.number).exists()";
  R.invite_codes={$code:{'.read':"auth.token.firebase.sign_in_provider == 'custom'",
    '.write':"auth.token.firebase.sign_in_provider == 'custom' && ((!data.exists() && root.child('conversations').child(newData.child('key').val()).child('memberSet').child(auth.token.number).exists()) || (data.exists() && root.child('conversations').child(data.child('key').val()).child('memberSet').child(auth.token.number).exists() && (!newData.exists() || newData.child('key').val() == data.child('key').val())))"}};
  R.user_convos={$uid:{'.read':"auth.token.number == $uid",$convoKey:{'.write':"auth.token.number == $uid || auth.token.number == '2015' || root.child('conversations').child($convoKey).child('memberSet').child(auth.token.number).exists()"}}};
  R.reports['.read']=adminRead; R.spam_flags['.read']=adminRead; R.blacklist['.read']=adminRead;
  if(STRICT){ R.presence['.read']=adminRead; R.read_receipts['.read']=adminRead; R.reactions['.read']=adminRead; }
}
  return rules;
}
module.exports={buildRules};


