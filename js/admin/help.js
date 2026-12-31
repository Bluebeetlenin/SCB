// Plain-English help for the Admin Panel: what each tab is for, what your role can do
// there, and what the words mean. It only explains; it changes nothing.
const ADMIN_WORDS={
  ban:['Ban','Signs the person out and blocks them from the app until someone lifts it.'],
  shadow:['Shadow-mute','Their messages are silently not delivered, for a set time. They are not told.'],
  verify:['Verified','The blue tick: the owner has confirmed who this account is.'],
  badge:['Badge','A small mark on a profile. It gives no extra powers.'],
  devkey:['Developer key','A 10-digit code each admin creates once. It is asked for before anything that deletes, edits or cannot be undone. Keep it safe: it is shown only once. Never share it.'],
  report:['Report','A person telling us something is wrong, sometimes with messages attached as evidence.'],
  spam:['Spam flag','A warning that an account looks like it is sending junk.'],
  sla:['SLA','Service level: how long reports and spam flags wait before someone deals with them.'],
  resolve:['Resolve','Mark it as dealt with. Do what is needed first, then resolve.'],
  permission:['Permission','One thing you are allowed to do. A role such as Tester or Moderator is a set of them. Only the owner changes them.'],
  diagnostics:['Diagnostics','An automatic health check of the app.'],
  deploy:['Deploy','Publishing a new version of the app. Everyone gets it.'],
  lockdown:['Lockdown','An emergency stop for the whole app. Only the owner uses it.']
};
// does: [permission needed (null: anyone on the tab), what to do]
const ADMIN_HELP={
  overview:{name:'Overview',what:'A summary of how busy the app is: accounts, activity and open reports.',
    does:[[null,'Start here. If open reports are above zero, go to Reports.']],words:['report']},
  users:{name:'Users',what:'Every account. Find a person and act on their account.',
    does:[[null,'Open Record to see their profile, reports, flags and notes before you decide anything.'],
      ['users_ban','Shadow-mute someone who is flooding others. It lifts by itself.'],
      ['users_ban','Ban only for serious or repeated harm. Unban undoes it.'],
      ['badges_grant','Use Badges to give or take away a badge.']],words:['ban','shadow','verify','badge','devkey']},
  groups:{name:'Groups',what:'Groups and servers.',
    does:[[null,'Check a group that someone has reported.'],['groups_delete','Delete a group only if it breaks the rules. It cannot be undone.']],words:['devkey']},
  reports:{name:'Reports',what:'What people have reported. Deal with the oldest open ones first.',
    does:[[null,'Read the reason and the attached messages.'],[null,'Press View user to see their history.'],
      ['reports_resolve','Act if needed, then press Mark resolved.']],words:['report','resolve','devkey']},
  spam:{name:'Spam',what:'Accounts flagged for sending junk.',
    does:[[null,'Check whether it really is junk. A busy friendly person is not a spammer.'],
      ['spam_resolve','Press Dismiss for a false alarm.'],['users_ban','Ban a clear spam account.']],words:['spam','ban','resolve']},
  sla:{name:'SLA',what:'How quickly reports and spam flags are being handled.',
    does:[[null,'Look for items that have waited a long time, and deal with those first.'],['moderation_export','Export the moderation log when the owner asks.']],words:['sla','report','spam']},
  feedback:{name:'Feedback',what:'Ratings, ideas and bug reports sent from the app.',
    does:[[null,'Read bug reports and try to make the problem happen again.'],['feedback_manage','Reply, then mark it resolved.'],['digest_send','Send the weekly summary to the admins.']],words:['resolve']},
  code:{name:'Code',what:'Changes the app for every person using it.',
    does:[[null,'Do not publish anything unless the owner has asked you to.']],words:['deploy','devkey']},
  errors:{name:'Errors',what:'Problems the app has recorded by itself.',
    does:[[null,'Note the error code (it starts with SCB-) and what you were doing, and send both to the owner.'],[null,'Do not clear the log before the owner has seen it.']],words:['devkey']},
  diagnostics:{name:'Diagnostics',what:'Checks that the parts of the app are working.',
    does:[[null,'Run it when something seems broken.'],[null,'Send the failed lines to the owner.']],words:['diagnostics']},
  testing:{name:'Testing',what:'The checklist of things to try in the app, to find problems before people do.',
    does:[[null,'Pick an area you were given and do each step in the app.'],
      [null,'Tap a row once for Pass, twice for Fail, three times to clear.'],
      [null,'For a Fail, write down what you did, what you expected and what happened.'],
      [null,'Press Copy report and send it to the owner. Ticks are saved on this device only.']],words:['permission','diagnostics']},
  ownertools:{name:'Owner Tools',what:'Dangerous tools kept for the owner.',
    does:[[null,'Read the warning on each tool before you press it.']],words:['lockdown','devkey']}
};
function _helpEl(tag,cls,text){
  const el=document.createElement(tag);
  if(cls) el.className=cls;
  if(text!=null) el.textContent=text;
  return el;
}
function renderAdminHelp(tab){
  const box=document.getElementById('admin-help'), help=ADMIN_HELP[tab];
  if(!box) return;
  box.hidden=!help;
  const body=document.getElementById('admin-help-body');
  body.textContent='';
  if(!help) return;
  body.append(_helpEl('p','',help.what));
  const steps=_helpEl('ul');
  help.does.filter(([perm])=>!perm||hasPermission(perm)).forEach(([,text])=>steps.append(_helpEl('li','',text)));
  const words=_helpEl('div','admin-words');
  body.append(_helpEl('strong','','What you can do here'),steps,_helpEl('strong','','Words used here (tap one)'),words);
  help.words.forEach(key=>{
    const word=_helpEl('details','admin-word');
    word.append(_helpEl('summary','',ADMIN_WORDS[key][0]),_helpEl('p','',ADMIN_WORDS[key][1]));
    words.append(word);
  });
  // Your job: only the tabs your role can open.
  const mine=_helpEl('div','admin-help-tabs');
  Object.keys(ADMIN_HELP).filter(t=>t!=='ownertools'&&canSeeAdminTab(t)).forEach(t=>{
    const go=_helpEl('button','btn btn-ghost btn-sm',ADMIN_HELP[t].name);
    go.type='button'; go.title=ADMIN_HELP[t].what; go.onclick=()=>switchAdminTab(t);
    mine.append(go);
  });
  const yours=_helpEl('details','admin-word');
  yours.append(_helpEl('summary','','Your other tabs'),mine);
  body.append(yours);
  document.getElementById('admin-dash-content').scrollTop=0;
}
// Open until someone folds it away; the choice is remembered and can be undone.
(function(){
  const box=document.getElementById('admin-help');
  if(!box) return;
  try{ if(localStorage.getItem('scb_admin_help')==='closed') box.open=false; }catch(e){ /* private window: stays open */ }
  box.addEventListener('toggle',()=>{
    if(!box.open){ saveLocal('scb_admin_help','closed'); return; }
    try{ localStorage.removeItem('scb_admin_help'); }catch(e){ /* nothing was saved */ }
  });
})();
(function(){
  const before=switchAdminTab;
  switchAdminTab=function(tab){
    before.apply(this,arguments);
    renderAdminHelp(canSeeAdminTab(tab)?tab:'');
  };
})();
