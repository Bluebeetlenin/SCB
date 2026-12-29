// Member-only chat reading, in two publishable stages built from the live rules
// (DATABASE_RULES_CANDIDATE_FRIENDS.json):
//  1. DATABASE_RULES_CANDIDATE_CONVOINDEX.json: adds user_convos/ and invite_codes/.
//     Nothing is taken away, so the app keeps working while the index is filled.
//  2. DATABASE_RULES_CANDIDATE_CONVO.json: stage 1, plus a chat is readable only by
//     its members and by admins whose permissions need it. Needs the convo_index
//     flag on and the index filled first (order in DATABASE_RULES_PLAN.md).
// Not published: each needs the owner's console paste.
// Test: node scripts/local-test/rules-candidate-convo.test.js
// Run: node scripts/build-candidate-convo-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const out=(name,o)=>{ fs.writeFileSync(path.join(root,name),JSON.stringify(o,null,2)+'\n'); console.log('wrote '+name); };
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_FRIENDS.json'),'utf8'));
const r=base.rules;
if(r.user_convos||r.invite_codes) throw new Error('base already has the chat index rules');
const LOCK="(root.child('lockdown').child('active').val() != true || (auth != null && auth.token.number == '2015'))";
const ME="auth != null && auth.token.firebase.sign_in_provider == 'custom'";
const rule=expr=>LOCK+" && ("+ME+" && "+expr+")";
const OWNER="auth.token.number == '2015'";
const member=key=>"root.child('conversations').child("+key+").child('memberSet').child(auth.token.number).exists()";
r.user_convos={ $uid:{
  '.read':rule("auth.token.number == $uid"),
  // Your own list, or a member of that chat adding it to someone else's list.
  $convoKey:{ '.write':rule("(auth.token.number == $uid || "+OWNER+" || "+member('$convoKey')+")"),
    '.validate':"newData.isBoolean()" }
}};
r.invite_codes={ $code:{
  '.read':rule("true"),
  '.write':rule("("+OWNER+" || (!data.exists() && "+member("newData.child('key').val()")+") || (data.exists() && "+member("data.child('key').val()")+" && (!newData.exists() || newData.child('key').val() == data.child('key').val())))")
}};
out('DATABASE_RULES_CANDIDATE_CONVOINDEX.json',base);

const AA="root.child('users').child(auth.token.number).child('adminAccess')";
const ADMIN="("+AA+".exists() && (!"+AA+".child('expiresAt').exists() || "+AA+".child('expiresAt').val() > now))";
// Only the permissions whose screens read other people's chats.
const SEES=['overview','digest_send','moderation_export','groups_view','groups_delete','reports_view','reports_resolve'];
const admin="("+ADMIN+" && (!"+AA+".child('v').exists()"+SEES.map(p=>" || "+AA+".child('can').child('"+p+"').val() == true").join('')+"))";
r.conversations['.read']=rule("("+OWNER+" || "+admin+")");
// A chat with no memberSet yet stays readable, as the write rule already treats it.
r.conversations.$convoId['.read']=rule("(!data.child('memberSet').exists() || data.child('memberSet').child(auth.token.number).exists() || "+OWNER+" || "+admin+")");
out('DATABASE_RULES_CANDIDATE_CONVO.json',base);
