// Builds DATABASE_RULES_CANDIDATE_FRIENDS.json: DATABASE_RULES_CANDIDATE_ROLES.json plus
//  1. friends/ and friend_requests/, private to the two people in each row, and
//  2. syntax_meetings readable and writable one meeting at a time, so nobody can list
//     every meeting code and read its chat.
//
// Not published: needs the owner's console paste.
// Test: node scripts/local-test/rules-candidate-friends.test.js
// Run: node scripts/build-candidate-friends-rules.js
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_ROLES.json'),'utf8'));
const r=base.rules;
const LOCK="(root.child('lockdown').child('active').val() != true || (auth != null && auth.token.number == '2015'))";
const ME="auth != null && auth.token.firebase.sign_in_provider == 'custom'";
const rule=expr=>LOCK+" && ("+ME+" && "+expr+")";
if(r.friends||r.friend_requests) throw new Error('base already has friends rules');
const asked=(to,from)=>"root.child('friend_requests').child("+to+").child("+from+").exists()";
const added={
  friends:{ $uid:{
    '.read':rule("auth.token.number == $uid"),
    // Either side may remove a friendship. Making one needs a request from the other person to you.
    $other:{
      '.write':rule("$uid != $other && (auth.token.number == $uid || auth.token.number == $other) && (!newData.exists() || (auth.token.number == $uid && "+asked('$uid','$other')+") || (auth.token.number == $other && "+asked('$other','$uid')+"))"),
      '.validate':"newData.isNumber()"
    }
  }},
  friend_requests:{ $to:{
    '.read':rule("auth.token.number == $to"),
    $from:{
      '.read':rule("auth.token.number == $from"),
      '.write':rule("$from != $to && ((auth.token.number == $from && (!newData.exists() || root.child('users').child($to).exists())) || (auth.token.number == $to && !newData.exists()))"),
      '.validate':"newData.isNumber()"
    }
  }}
};
const meetings=r.syntax_meetings;
if(!meetings || !meetings['.read'] || !meetings['.write']) throw new Error('syntax_meetings changed shape, update this script');
r.syntax_meetings={ $meetingId:{'.read':meetings['.read'],'.write':meetings['.write']} };
// The catch-all stays last.
const {$other,...named}=r;
base.rules=Object.assign(named,added,$other?{$other}:{});
fs.writeFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_FRIENDS.json'),JSON.stringify(base,null,2)+'\n');
console.log('wrote DATABASE_RULES_CANDIDATE_FRIENDS.json');
