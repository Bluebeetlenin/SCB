// Builds DATABASE_RULES_CANDIDATE_ADMIN.json: the current admin-reads candidate
// (DATABASE_RULES_CANDIDATE_READS.json) with ONE more change: the admin branch of
// users/$uid.write can no longer touch adminAccess or pwd.
//
// Found Dec 21 2026 (security audit): that branch lets ANY account with
// adminAccess — even the lowest level, e.g. a moderator — write the ENTIRE record
// of ANY other user, with no restriction on which fields change. In the emulator,
// an account with only moderator-level adminAccess could set its own adminAccess
// to {level:'owner'} (self-escalation to full owner), or overwrite the real
// owner's (#2015) `pwd` field outright (account takeover) — both confirmed
// against this exact rule text with fake data, no live data touched.
//
// The fix requires the admin branch to leave adminAccess and pwd exactly as they
// were (and stops anyone but the owner changing values inside adminAccess). Delegated admins keep every legitimate use of this branch (the single
// whole-table saveUsers() write used to ban/unban users, clear 2FA, remove face
// data, etc. — see the SCB_CANONICAL_RULES comment in js/admin/tools.js) because
// none of those flows touch adminAccess or pwd on another account; only the
// owner-only "Grant/revoke admin access" button (js/admin/panel.js, gated to
// me.number===ADMIN_NUMBER in the UI) and the owner's own auth.token.number=='2015'
// rule branch can still change adminAccess, and nothing but a user's own
// password-change/recovery flow (already routed through the self-write branch,
// which the rule leaves untouched) can change a `pwd` field.
//
// Not published — needs Steve's "do it" and a console paste, like every other
// rules change here. Test: node scripts/local-test/rules-candidate-admin.test.js
// Run: node scripts/build-candidate-admin-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_READS.json'),'utf8'));
const uidWrite=base.rules.users.$uid['.write'];
const adminCheck="(root.child('users').child(auth.token.number).child('adminAccess').exists() && (!root.child('users').child(auth.token.number).child('adminAccess').child('expiresAt').exists() || root.child('users').child(auth.token.number).child('adminAccess').child('expiresAt').val() > now))";
const count=uidWrite.split(adminCheck).length-1;
if(count!==1) throw new Error('expected exactly one admin-check clause in users/$uid.write, found '+count+' — base rules changed shape, update this script');
// Rules cannot compare two objects (val() of a node with children never matches), and
// adminAccess is an object. So: the write rule checks it is not added, removed or made
// permanent, and the .validate rules below check that no value inside it changes.
const had="data.child('adminAccess').exists()", has="newData.child('adminAccess').exists()";
const keepsExpiry="(!data.child('adminAccess').child('expiresAt').exists() || newData.child('adminAccess').child('expiresAt').exists() || !"+has+")";
const selfOld="newData.child('adminAccess').val() == data.child('adminAccess').val()";
if(uidWrite.split(selfOld).length!==2) throw new Error('self branch changed shape, update this script');
const self="("+had+" || !"+has+") && "+keepsExpiry; // giving up your own access is fine
const scoped="("+adminCheck+" && "+has+" == "+had+" && "+keepsExpiry+" && newData.child('pwd').val() == data.child('pwd').val())";
base.rules.users.$uid['.write']=uidWrite.replace(selfOld,self).replace(adminCheck,scoped);
const owner="auth.token.number == '2015'";
base.rules.users.$uid.adminAccess={
  '.validate':owner+" || (newData.hasChildren() && data.hasChildren()) || newData.val() == data.val()",
  '$field':{'.validate':owner+" || (newData.hasChildren() && data.hasChildren()) || newData.val() == data.val()",
    '$item':{'.validate':owner+" || newData.val() == data.val()"}}
};
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_ADMIN.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_ADMIN.json');
