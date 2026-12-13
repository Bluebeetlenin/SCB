// Backup codes for two-factor sign-in: making, saving (hashed), copy, download, using one.
// Run: node scripts/local-test/backup-codes.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs'); const crypto=require('crypto');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const sha=t=>crypto.createHash('sha256').update(t).digest('hex');
(async()=>{
const b=await chromium.launch(), ctx=await b.newContext({acceptDownloads:true,viewport:{width:1280,height:800}}), p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
await p.evaluate(async()=>{ await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y'); me={number:'1111',name:'T',totpEnabled:true}; });

console.log('making codes');
const codes=await p.evaluate(()=>generateBackupCodes());
ok(codes.length===10&&new Set(codes).size===10,'10 different codes');
ok(codes.every(c=>/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(c)),'each looks like ABCD-2345 with no look-alike letters (0 O 1 I)');
const h=await p.evaluate(async c=>hashBackupCode('1111',c.toLowerCase().replace('-',' ')),codes[0]);
ok(h===sha('scb-backup:1111:'+codes[0].replace('-','')),'the hash matches what the Worker computes (case, dash and spaces ignored)');

console.log('the dialog');
await p.evaluate(()=>makeBackupCodes()); await p.waitForTimeout(500);
ok(await p.evaluate(()=>document.getElementById('backup-codes-modal').classList.contains('visible')),'the backup codes dialog opens');
const shown=await p.evaluate(()=>[...document.querySelectorAll('#backup-codes-list .backup-code')].map(e=>e.textContent));
ok(shown.length===10,'it shows 10 codes');
const stored=await p.evaluate(()=>__fake.get('/users_private/1111/backupCodes'));
ok(stored&&Object.keys(stored).length===10&&shown.every(c=>stored[sha('scb-backup:1111:'+c.replace('-',''))]===true),'only the hashes are saved, one per shown code');
ok(!JSON.stringify(stored).includes(shown[0].replace('-','')),'no plain code is stored');
ok(await p.evaluate(()=>document.querySelectorAll('.overlay.visible').length===1),'exactly one dialog is open');

console.log('copy and download');
await p.evaluate(()=>{ window.__clip=null; Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.__clip=t;return Promise.resolve();}},configurable:true}); });
await p.click('[data-act=backupCodesCopy]'); await p.waitForTimeout(300);
const clip=await p.evaluate(()=>window.__clip);
ok(clip&&shown.every(c=>clip.includes(c))&&/Each code works once/.test(clip),'Copy puts every code (and the note) on the clipboard');
const [dl]=await Promise.all([p.waitForEvent('download'),p.click('[data-act=backupCodesDownload]')]);
ok(dl.suggestedFilename()==='SoCloudyBro-backup-codes.txt','Download gives SoCloudyBro-backup-codes.txt');
const txt=fs.readFileSync(await dl.path(),'utf8');
ok(shown.every(c=>txt.includes(c))&&/Account: #1111/.test(txt)&&!/password/i.test(txt.replace(/Keep this file private/,'')),'the file lists every code and the account number, never a password');
await p.click('[data-act=backupCodesDone]'); await p.waitForTimeout(400);
ok(await p.evaluate(()=>!document.getElementById('backup-codes-modal').classList.contains('visible')&&document.getElementById('backup-codes-list').children.length===0),'"I saved them" closes it and clears the codes from the page');

console.log('settings row');
await p.evaluate(()=>{ me.totpEnabled=true; return refreshBackupCodesCount(); }); await p.waitForTimeout(300);
let row=await p.evaluate(()=>({shown:getComputedStyle(document.getElementById('backup-codes-row')).display!=='none',text:document.getElementById('backup-codes-status').textContent}));
ok(row.shown&&/^10 unused/.test(row.text),'with 2FA on the row shows how many are left: '+row.text);
await p.evaluate(()=>{ me.totpEnabled=false; return refreshBackupCodesCount(); });
ok(await p.evaluate(()=>getComputedStyle(document.getElementById('backup-codes-row')).display==='none'),'with 2FA off the row is hidden');

console.log('turning on 2FA offers the codes');
await p.evaluate(()=>{ me.totpEnabled=false; __fake.seed({'/users_private/1111/backupCodes':null}); window.verifyTotpCode=async()=>true; window.saveUsers=async()=>{}; window.getUsers=async()=>[{number:'1111'}]; _pendingTotpSecret='JBSWY3DPEHPK3PXP'; document.getElementById('totp-confirm-code').value='123456'; });
await p.evaluate(()=>confirmTotpSetup()); await p.waitForTimeout(800);
ok(await p.evaluate(()=>document.getElementById('backup-codes-modal').classList.contains('visible')&&!document.getElementById('totp-setup-modal').classList.contains('visible')&&document.querySelectorAll('.overlay.visible').length===1),'after "Enable 2FA" the setup closes and the backup codes open (one dialog)');
await p.evaluate(()=>closeBackupCodes());

console.log('using a code at login');
ok(await p.evaluate(()=>looksLikeBackupCode('abcd-2345')&&looksLikeBackupCode('ABCD2345')&&!looksLikeBackupCode('123456')&&!looksLikeBackupCode('abc')),'told apart from a 6-digit app code');
const run=(reply)=>p.evaluate(async reply=>{
  pending2fa={user:{number:'1111',totpEnabled:true,totpSecret:'X'},pwdToStore:'p'}; _loginRawPwd='pw'; localStorage.removeItem('cc_ratelimit_2fa_1111');
  document.getElementById('login-2fa-code').value='abcd-2345'; document.getElementById('login-2fa-error').textContent='';
  const calls={backup:null,totp:'unset',finished:false};
  const realUp=window._tryUpgradeToCustomAuth, realFin=window.finishLogin;
  window._tryUpgradeToCustomAuth=async()=>{ calls.backup=_scbMintBackup; calls.totp=_scbMintTotp; _lastMintTwoFa=reply; return reply==='verified'; };
  window.finishLogin=async()=>{ calls.finished=true; calls.totpAtFinish=_scbMintTotp; };
  try{ await submit2faCode(); } finally{ window._tryUpgradeToCustomAuth=realUp; window.finishLogin=realFin; }
  calls.error=document.getElementById('login-2fa-error').textContent; calls.after={backup:_scbMintBackup};
  return calls; },reply);
let c=await run('verified');
ok(c.backup==='abcd-2345'&&c.totp===null&&c.finished&&c.after.backup===null,'a backup code is sent to the Worker (not as an app code), sign-in finishes, and it is not kept');
c=await run('off');
ok(c.finished===false&&/Incorrect code/.test(c.error),'if the Worker did not confirm it, sign-in is refused: '+c.error);
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
