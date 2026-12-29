// Security audit finding (Dec 21 2026), fixed Dec 22 2026: security-question account
// recovery used to mint a real session with no 2FA check at all, even when the account
// had 2FA turned on - the Worker's checkTwoFactor() only looked at password/Google
// logins. Now the recovery flow asks for the code too, same as a password login.
// Run: node scripts/local-test/recovery-2fa.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b,{seed:{
  'users/5555': { number: 5555, name: 'Dana', secQuestions: [{q:'pet',hash:'s$x'},{q:'city',hash:'s$y'}], totpEnabled: true, totpSecret: 'JBSWY3DPEHPK3PXP' }
}});
const r=await p.evaluate(async()=>{
  const out={}; let mintCalls=[];
  window.getUsers=async()=>[{number:5555,secQuestions:[{q:'pet',hash:'s$x'},{q:'city',hash:'s$y'}],totpEnabled:true,totpSecret:'JBSWY3DPEHPK3PXP',trustedDevices:[]}];
  window.verifyPassword=async(answer)=>answer==='fido'||answer==='nyc';
  window.isThisDeviceTrusted=async()=>false;
  window._tryUpgradeToCustomAuth=async(number,proof)=>{
    mintCalls.push({number,proof:JSON.parse(JSON.stringify(proof))});
    if(!proof||!proof.secAnswers) return false;
    if(_scbMintTotp==='123456'){ _lastMintTwoFa='verified'; return true; }
    _lastMintTwoFa=null; return false;
  };
  openRecoverAccount();
  document.getElementById('recover-number-input').value='5555';
  await recoverSubmitStep();
  out.afterNumber={visible:getComputedStyle(document.getElementById('recover-step-questions')).display};

  document.getElementById('recover-a1-input').value='fido';
  document.getElementById('recover-a2-input').value='nyc';
  await recoverSubmitStep();
  out.afterAnswers={
    questionsHidden:getComputedStyle(document.getElementById('recover-step-questions')).display==='none',
    codeVisible:getComputedStyle(document.getElementById('recover-step-2fa')).display!=='none',
    newpassVisible:getComputedStyle(document.getElementById('recover-step-newpass')).display!=='none',
    btnText:document.getElementById('recover-step-btn').textContent,
    mintCallsSoFar:mintCalls.length
  };

  document.getElementById('recover-2fa-code-input').value='000000';
  await recoverSubmitStep();
  out.afterWrongCode={
    error:document.getElementById('recover-2fa-error').textContent,
    newpassVisible:getComputedStyle(document.getElementById('recover-step-newpass')).display!=='none',
    verified:!!(_recoverState&&_recoverState.verified)
  };

  document.getElementById('recover-2fa-code-input').value='123456';
  await recoverSubmitStep();
  out.afterRightCode={
    newpassVisible:getComputedStyle(document.getElementById('recover-step-newpass')).display!=='none',
    btnText:document.getElementById('recover-step-btn').textContent,
    verified:!!(_recoverState&&_recoverState.verified)
  };
  out.mintProofTypes=mintCalls.map(c=>Object.keys(c.proof).sort().join(','));
  return out;
});
ok(r.afterNumber.visible!=='none','step 1 moves on to the answers step');
ok(r.afterAnswers.questionsHidden,'correct answers leave the answers step');
ok(r.afterAnswers.codeVisible,'and show the 2FA code step instead of finishing (this account has 2FA on)');
ok(!r.afterAnswers.newpassVisible,'the new-password step is not shown yet');
ok(r.afterAnswers.btnText==='Verify Code','the button now asks to verify the code');
ok(r.afterAnswers.mintCallsSoFar===0,'no session is minted just from the two correct answers - that used to be the whole bug');
ok(r.afterWrongCode.error&&!r.afterWrongCode.newpassVisible&&!r.afterWrongCode.verified,'a wrong code is refused and nothing is unlocked');
ok(r.afterRightCode.newpassVisible&&r.afterRightCode.verified&&r.afterRightCode.btnText==='Reset Password','the right code finally unlocks the new-password step');
ok(r.mintProofTypes.every(t=>t==='check2fa,secAnswers'),'every mint attempt used the security answers, never a password');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await b.close();
console.log(failed?('\n'+failed+' FAILED'):'\nall passed');
process.exit(failed?1:0);
})();
