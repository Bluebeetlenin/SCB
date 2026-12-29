// Builds the database rules for the emulator tests and for the proposed file.
// mode: 'hardened' (today's rules plus every fix that needs no app change), 'current' (today's canonical rules), 'draft' (step-3 draft as written), 'strict' (draft without the node-level conversations .write, plus presence/read_receipts/reactions admin-read).
const fs=require('fs'), path=require('path'), vm=require('vm');
function buildRules(mode){
  if(mode==='live'){ // the rules that are published today (copied from the console Dec 18 2026) plus ONLY the lockdown switch
    const L=JSON.parse(fs.readFileSync(path.join(__dirname,'../../DATABASE_RULES_LIVE_2026-12-18.json'),'utf8'));
    applyLockdown(L.rules); return L;
  }
  const src=fs.readFileSync(path.join(__dirname,'../../js/admin/tools.js'),'utf8');
  const a=src.indexOf('const SCB_CANONICAL_RULES = {'), b=src.indexOf('\n};',a)+3;
  const rules=vm.runInNewContext('('+src.slice(a,b).replace('const SCB_CANONICAL_RULES =','').replace(/;\s*$/,'')+')');
  const R=rules.rules, STRICT=mode==='strict', CURRENT=mode==='current'||mode==='hardened';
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
  if(mode==='hardened') hardenNow(R);
  if(mode!=='current') applyLockdown(R);
  return rules;
}

// 'hardened' = TODAY's rules (works with the app as it is now) plus every fix that needs no app migration.
// What it deliberately leaves open (needs the staged rollout in PRIVATE-NOTES.md): the whole-table users read, the
// node-level conversations read/write, anonymous sign-up writes. See DATABASE_RULES_PLAN.md.
function hardenNow(R){
  const CUSTOM="auth != null && auth.token.firebase.sign_in_provider == 'custom'";
  const ADMIN=R.errors['.read'];
  const own=(k)=>"("+k+".beginsWith(auth.token.number + '_') || "+k+".endsWith('_' + auth.token.number))";
  // 1. Nodes the app never touches: nobody but admins (the Worker bypasses rules).
  for(const n of ['presence','read_receipts','reactions','pin_messages','polls','user_stats','invites','leaderboards']){
    R[n]={'.read':ADMIN,'.write':ADMIN,'$other':{'.read':false}};
  }
  R.notifications={$uid:{'.read':'auth.token.number == $uid','.write':ADMIN}};
  // 2. Calls: only the two people in the call (pair key 'a_b') may write; no bulk wipe; no anonymous read.
  R.calls={'.read':CUSTOM,'.indexOn':['at','caller','callee','status'],$pairKey:{'.write':CUSTOM+" && ("+own('$pairKey')+" || "+ADMIN.replace(/^auth != null && /,'')+")"}};
  // 3. voice / races / meetings: keep per-room writes but no whole-node wipe and no anonymous read.
  for(const n of ['voice','races','syntax_meetings']) R[n]={'.read':CUSTOM,$id:{'.write':CUSTOM}};
  // 4. feedback and errors: create-only with size limits; only admins read, edit or delete.
  const lim={'.validate':"newData.isString() ? newData.val().length <= 5000 : true"};
  R.feedback={'.read':ADMIN,'.write':ADMIN,$id:{'.write':CUSTOM+" && !data.exists() && "+own('$id'),'.validate':'newData.hasChildren()',$f:Object.assign({$s:lim},lim)}};
  R.errors={'.read':ADMIN,'.write':ADMIN,'.indexOn':['ts'],$id:{'.write':CUSTOM+" && !data.exists()",'.validate':'newData.hasChildren()',$f:Object.assign({$s:lim},lim)}};
  // 5. admin_site: visitors read only what the update banner and sign-up need; the audit log etc. are admin-only.
  const A=R.admin_site, site="auth != null";
  A['.read']=ADMIN; // admins read the whole node (Code tab); everyone else only the children below
  for(const k of ['html','version','note','updated_at','updated_by','feature_flags','reserved_numbers']) A[k]=Object.assign(A[k]||{},{'.read':site});
  for(const k of ['audit_log','self_destructed_log','diagnostics_ping','ban_settings']) A[k]=Object.assign(A[k]||{},{'.read':ADMIN});
  // 6. reports / spam_flags: only real accounts (not anonymous visitors) may read or create entries.
  R.reports['.read']=CUSTOM; R.spam_flags['.read']=CUSTOM;
  R.reports.$reportId['.write']=R.reports.$reportId['.write'].replace(/^auth != null && /,CUSTOM+' && ');
  R.spam_flags.$flagId['.write']=R.spam_flags.$flagId['.write'].replace(/^auth != null && /,CUSTOM+' && ');
  // blacklist stays create-by-anyone: a brand-new (anonymous) under-age sign-up writes its own device block (js/auth/account.js).
}




// Lockdown: while `lockdown/active` is true every rule refuses everyone except the owner (#2015), so a sealed site
// cannot be read or changed by anyone else, even by a modified browser. The status record is public (the page
// must know to sign itself out); details, incidents and the alert are owner-only. Only the owner (or the Worker) writes them.
function applyLockdown(R){
  const OWNER="auth != null && auth.token.number == '2015'";
  const LOCK="(root.child('lockdown').child('active').val() != true || ("+OWNER+"))";
  const skip=['lockdown','lockdown_private','security_alert','security_incidents'];
  const wrap=(node)=>{
    for(const k of Object.keys(node)){
      const v=node[k];
      if(k==='.read'||k==='.write'){
        if(v===false) continue;
        node[k]=LOCK+" && ("+(v===true?'true':v)+")";
      } else if(v&&typeof v==='object'&&k[0]!=='.') wrap(v);
    }
  };
  for(const k of Object.keys(R)){ if(skip.includes(k)||k[0]==='.') continue; if(R[k]&&typeof R[k]==='object') wrap(R[k]); }
  for(const k of ['.read','.write']){ if(R[k]!==false&&R[k]!==undefined) R[k]=LOCK+" && ("+(R[k]===true?'true':R[k])+")"; }
  R.lockdown={'.read':true,'.write':OWNER};
  R.lockdown_private={'.read':OWNER,'.write':OWNER};
  R.security_alert={'.read':OWNER,'.write':false};
  R.security_incidents={'.read':OWNER,'.write':false,'.indexOn':['at']};
}
module.exports={buildRules,applyLockdown};
