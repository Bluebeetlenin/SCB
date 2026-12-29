// Builds DATABASE_RULES_CANDIDATE_ROLES.json: DATABASE_RULES_CANDIDATE_PARENT.json
// with ONE change: an admin's database powers follow their permissions.
//
// Before: any account with adminAccess (a tester too) could use every admin branch.
// Now: access saved by the current permission editor (adminAccess/v exists) only
// gets what adminAccess/can/<permission> says. Access saved earlier (no v) keeps
// full admin until the owner saves it again.
//
// Not published: needs the owner's "do it" and a console paste.
// Test: node scripts/local-test/rules-candidate-roles.test.js
// Run: node scripts/build-candidate-roles-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const rules=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_PARENT.json'),'utf8'));
const AA="root.child('users').child(auth.token.number).child('adminAccess')";
const ADMIN="("+AA+".exists() && (!"+AA+".child('expiresAt').exists() || "+AA+".child('expiresAt').val() > now))";
const OWNER="auth.token.number == '2015'";
// An admin who holds at least one of these permissions (or has old-style access).
const can=(...perms)=>"("+ADMIN+" && (!"+AA+".child('v').exists()"+perms.map(p=>" || "+AA+".child('can').child('"+p+"').val() == true").join('')+"))";
function narrow(node,key,perms){
  const n=node[key].split(ADMIN).length-1;
  if(n!==1) throw new Error('expected one admin clause in '+key+', found '+n+' (base rules changed shape)');
  node[key]=node[key].replace(ADMIN,can(...perms));
}
const r=rules.rules;
const REPORT_READERS=['reports_view','reports_resolve','sla_view','moderation_export','digest_send','overview','users_view'];
narrow(r.users.$uid,'.write',['users_ban','users_delete','badges_grant']);
narrow(r.conversations.$convoId,'.write',['groups_delete','reports_resolve']);
narrow(r.updates,'.write',['code_update','digest_send']);
narrow(r.reports,'.read',REPORT_READERS);
narrow(r.reports.$reportId,'.write',['reports_resolve']);
narrow(r.blacklist,'.read',['users_ban','overview']);
narrow(r.blacklist.$entryId,'.write',['users_ban']);
narrow(r.spam_flags,'.read',['spam_view','spam_resolve','sla_view','users_view','overview']);
narrow(r.spam_flags.$flagId,'.write',['spam_resolve']);
narrow(r.errors,'.read',['errors_view','diagnostics_view']);
narrow(r.admin_site,'.write',['code_update']);

// The few admin_site paths other admin screens write. A deeper .write only adds access.
const guard="(root.child('lockdown').child('active').val() != true || ("+OWNER+")) && auth != null && ";
const child=(name,rule)=>{ r.admin_site[name]=Object.assign({},r.admin_site[name],rule); };
const anyAdmin={'.write':guard+"!data.exists() && "+ADMIN};
child('audit_log',{$id:anyAdmin});
child('self_destructed_log',{$id:anyAdmin});
child('reserved_numbers',{'.write':guard+can('users_delete')});
child('diagnostics_ping',{$n:{'.write':guard+"auth.token.number == $n && "+can('diagnostics_view')}});

// Nobody but the owner may remove or change "v": without it the access counts as old-style (full).
const uid=r.users.$uid;
const had="data.child('adminAccess').exists()", has="newData.child('adminAccess').exists()";
const keepsV="(!"+has+" || newData.child('adminAccess').child('v').val() == data.child('adminAccess').child('v').val())";
const selfStart="("+had+" || !"+has+") && ";
if(uid['.write'].split(selfStart).length!==2) throw new Error('self branch changed shape, update this script');
uid['.write']=uid['.write'].replace(selfStart,keepsV+" && "+selfStart);
const scopedEnd="newData.child('pwd').val() == data.child('pwd').val()";
if(uid['.write'].split(scopedEnd).length!==2) throw new Error('admin branch changed shape, update this script');
uid['.write']=uid['.write'].replace(scopedEnd,scopedEnd+" && "+keepsV);
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_ROLES.json'),JSON.stringify(rules,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_ROLES.json');
