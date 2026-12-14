// ── ADMIN → TESTING ─────────────────────────────────────────────────────────
// One place for the owner and testers: quick checks that run in this browser,
// a command box, a manual checklist that remembers ticks, and the shell
// commands (copy-paste) for the full test suite.
// Rules: nothing here writes to live data. Everything is read-only, or only
// touches this browser (localStorage, theme, language). Built with DOM calls,
// never innerHTML with user text, so the CSP stays happy.
const SCB_TEST_CHECKLIST = [
  { group:'Sign up and log in', items:[
    'Create an account (phone width and desktop)',
    'Log out, then log in again',
    'Wrong password shows an error and counts attempts',
    'Forgot password: security questions screen opens',
    'Passkey sign-in works (real device only)'
  ]},
  { group:'Two-factor and backup codes', items:[
    'Turn on 2FA: QR code and key show, code confirms',
    '10 backup codes show once: Copy works',
    '10 backup codes show once: Download .txt gives SoCloudyBro-backup-codes.txt',
    'Log in with the authenticator code',
    'Log in with a backup code, then the same code is refused',
    'Account with no email: 2FA code is asked first, then the add-email screen',
    'Settings → New codes replaces the old ones; count shows "10 unused"',
    'Turn 2FA off: backup codes are gone'
  ]},
  { group:'Chat', items:[
    'Open a DM, send, edit, delete',
    'Reply to a message, react, attach a file',
    'Search, note to self',
    'Create a group, add and remove a member',
    'Message request stays hidden until accepted',
    'Unread counts go up and clear'
  ]},
  { group:'Calls', items:[
    'Start and end a voice call (real devices)',
    'Call link opens and joins'
  ]},
  { group:'Settings and safety', items:[
    'Settings opens as one panel, every tab opens',
    'Privacy and consent screens open',
    'Parental controls need a saved date of birth',
    'Under-age date of birth is refused'
  ]},
  { group:'Look and feel', items:[
    'Phone 390px wide: no overlap, no sideways scroll',
    'Light and dark theme both readable',
    'Arabic or Urdu flips right to left',
    'German or Russian text fits the buttons',
    'Escape closes only the top dialog; Tab stays inside it'
  ]},
  { group:'Admin', items:[
    'Every admin tab opens',
    'Errors tab paints at once',
    'Diagnostics run clean'
  ]}
];

const SCB_TEST_COMMANDS = [
  { cmd:'node scripts/full-check.js --quick', what:'Fast check: syntax, stamps, CSP hashes, rules, unit tests' },
  { cmd:'node scripts/full-check.js', what:'Everything: quick check plus every browser and Worker test' },
  { cmd:'node scripts/local-test/backup-codes.test.js', what:'Backup codes: make, copy, download, use' },
  { cmd:'node scripts/local-test/twofa-before-email.test.js', what:'2FA code is asked before the add-email screen' },
  { cmd:'node scripts/local-test/two-factor-client.test.js', what:'Two-factor login screens' },
  { cmd:'node worker/test/two-factor.test.mjs', what:'Worker: 2FA and backup codes' },
  { cmd:'node scripts/local-test/rules.test.js', what:'Database rules on the emulator (add --strict or --current)' },
  { cmd:'node scripts/local-test/screens.js /tmp/screens dark', what:'Screenshots on phone, tablet and desktop (dark or light)' },
  { cmd:'node scripts/local-test/modal-shots.js /tmp/modals both dark', what:'Screenshot of every dialog' },
  { cmd:'node scripts/local-test/engines.js', what:'Firefox and Safari engine smoke check' },
  { cmd:'node scripts/local-test/live-check.js', what:'Live site, logged out, read-only' },
  { cmd:"SCB_NUMBER=2701 SCB_PW='<password>' node scripts/local-test/live-login-check.js /tmp/live", what:'Live site, logged in with a test account (type the password yourself)' },
  { cmd:'python3 scripts/csp_check.py repo', what:'Every inline script hash is in vercel.json' }
];

const SCB_TEST_KEY = ()=>'scb_testing_'+(me&&me.number||'anon');
function _testState(){ try{ return JSON.parse(localStorage.getItem(SCB_TEST_KEY())||'{}')||{}; }catch(e){ return {}; } }
function _testSave(st){ try{ localStorage.setItem(SCB_TEST_KEY(),JSON.stringify(st)); }catch(e){} }

// h('div',{class:'x',onclick:fn},child,'text') → element
function _th(tag,attrs){
  const el=document.createElement(tag);
  for(const k in (attrs||{})){
    if(k==='class') el.className=attrs[k];
    else if(k==='style') el.style.cssText=attrs[k];
    else if(k.slice(0,2)==='on') el[k]=attrs[k];
    else el.setAttribute(k,attrs[k]);
  }
  for(let i=2;i<arguments.length;i++){
    const c=arguments[i];
    if(c==null) continue;
    el.appendChild(typeof c==='string'?document.createTextNode(c):c);
  }
  return el;
}
function _testCopy(text){
  const done=()=>{ if(typeof showToast==='function') showToast('Copied','Paste it where you need it.'); };
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(text).then(done,()=>_testCopyFallback(text,done)); }
  else _testCopyFallback(text,done);
}
function _testCopyFallback(text,done){
  const ta=document.createElement('textarea'); ta.value=text; ta.style.cssText='position:fixed;opacity:0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); done(); }catch(e){}
  ta.remove();
}

// ── quick checks (read-only) ────────────────────────────────────────────────
const SCB_QUICK_TESTS = [
  { name:'Signed in with a real account', run:async()=>{
      const u=firebase.auth().currentUser;
      return u&&!u.isAnonymous?{pass:true,detail:'Account #'+(me&&me.number)}:{pass:false,detail:'Only an anonymous session'}; } },
  { name:'Database connection', run:async()=>{
      const v=await Promise.race([firebase.database().ref('.info/connected').once('value').then(s=>s.val()),new Promise(r=>setTimeout(()=>r('timeout'),5000))]);
      return v===true?{pass:true,detail:'.info/connected is true'}:{pass:false,detail:'.info/connected is '+v}; } },
  { name:'Browser is online', run:async()=>navigator.onLine?{pass:true,detail:'online'}:{pass:false,detail:'offline'} },
  { name:'No CSP violations this session', run:async()=>{
      const n=(window.__scbCspHits||[]).length;
      return n===0?{pass:true,detail:'none seen since this page loaded'}:{pass:false,detail:n+' blocked: '+window.__scbCspHits.slice(0,3).join(' | ')}; } },
  { name:'Errors logged this session', run:async()=>{
      const n=(typeof _errorLog!=='undefined'?_errorLog:[]).length;
      return n===0?{pass:true,detail:'none'}:{pass:true,warn:true,detail:n+' in the Errors tab'}; } },
  { name:'Message encryption round-trip', run:async()=>{
      const t='test-'+Math.random().toString(36).slice(2);
      return dec(enc(t))===t?{pass:true,detail:'enc → dec matches'}:{pass:false,detail:'decrypted text differs'}; } },
  { name:'Backup code maker and hash', run:async()=>{
      if(typeof generateBackupCodes!=='function') return {pass:false,detail:'backup code functions missing'};
      const c=generateBackupCodes();
      const h=await hashBackupCode('0000',c[0]);
      const ok=c.length===10&&new Set(c).size===10&&/^[0-9a-f]{64}$/.test(h);
      return ok?{pass:true,detail:'10 unique codes, SHA-256 hash ok (nothing saved)'}:{pass:false,detail:'bad codes or hash'}; } },
  { name:'Clipboard and file download available', run:async()=>{
      const ok=!!(navigator.clipboard&&navigator.clipboard.writeText)&&typeof Blob==='function'&&!!URL.createObjectURL;
      return ok?{pass:true,detail:'ok'}:{pass:true,warn:true,detail:'clipboard API missing; the Copy button falls back to a text box'}; } },
  { name:'Secure storage (IndexedDB, localStorage)', run:async()=>{
      try{ localStorage.setItem('scb_t','1'); localStorage.removeItem('scb_t'); }catch(e){ return {pass:false,detail:'localStorage blocked'}; }
      return window.indexedDB?{pass:true,detail:'ok'}:{pass:false,detail:'IndexedDB missing'}; } },
  { name:'Passkeys supported on this device', run:async()=>window.PublicKeyCredential?{pass:true,detail:'WebAuthn available'}:{pass:true,warn:true,detail:'not available here'} },
  { name:'Microphone and camera APIs', run:async()=>{
      const ok=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
      return ok?{pass:true,detail:'getUserMedia available (permission not requested)'}:{pass:true,warn:true,detail:'not available (needs https)'}; } }
];

window.__scbCspHits = window.__scbCspHits || [];
document.addEventListener('securitypolicyviolation',e=>{ try{ window.__scbCspHits.push((e.violatedDirective||'')+' '+(e.blockedURI||'')); }catch(_){} });

let _testResults=[];
async function _runQuickTests(listEl,summaryEl){
  _testResults=[];
  listEl.textContent='';
  summaryEl.textContent='Running…';
  for(const t of SCB_QUICK_TESTS){
    let r;
    try{ r=await t.run(); }catch(e){ r={pass:false,detail:'threw: '+e.message}; }
    _testResults.push({name:t.name,pass:!!r.pass,warn:!!r.warn,detail:r.detail||''});
    listEl.appendChild(_th('div',{class:'scb-test-row'},
      _th('span',{},r.pass?(r.warn?'⚠️':'✅'):'❌'),
      _th('span',{style:'flex:1;min-width:0'},_th('strong',{},t.name),_th('div',{style:'font-size:11px;color:var(--muted);word-break:break-word'},r.detail||''))));
  }
  const f=_testResults.filter(r=>!r.pass).length, w=_testResults.filter(r=>r.pass&&r.warn).length;
  summaryEl.textContent=f?f+' failed, '+w+' warnings':(w?'All passed, '+w+' warnings':'All passed');
}

// ── command box ─────────────────────────────────────────────────────────────
const SCB_TEST_CMDS = {
  help:{ what:'List the commands', run:async()=>Object.keys(SCB_TEST_CMDS).map(k=>k.padEnd(14)+SCB_TEST_CMDS[k].what).join('\n') },
  whoami:{ what:'Account, device and screen', run:async()=>['Account: #'+(me&&me.number),'Name: '+(me&&me.name),'2FA: '+(me&&me.totpEnabled?'on':'off'),'Screen: '+innerWidth+'x'+innerHeight+' @'+devicePixelRatio+'x','Touch: '+('ontouchstart' in window),'Language: '+(document.documentElement.lang||'?'),'Agent: '+navigator.userAgent].join('\n') },
  conn:{ what:'Database connection', run:async()=>'.info/connected = '+await firebase.database().ref('.info/connected').once('value').then(s=>s.val()) },
  diag:{ what:'Run the full diagnostics', run:async()=>{ const r=await _runSCBChecks(); const f=r.filter(x=>!x.pass); return r.length+' checks, '+f.length+' failed'+(f.length?'\n'+f.map(x=>'❌ '+x.name+' — '+x.detail).join('\n'):''); } },
  errors:{ what:'Last 10 logged errors', run:async()=>{ const l=(typeof _errorLog!=='undefined'?_errorLog:[]).slice(-10); return l.length?l.map(e=>(e.code||'')+' '+(e.message||'')).join('\n'):'No errors logged.'; } },
  flags:{ what:'Feature flags as the app sees them', run:async()=>JSON.stringify(typeof _featureFlagsCache!=='undefined'?_featureFlagsCache:{},null,1) },
  csp:{ what:'CSP violations seen this session', run:async()=>window.__scbCspHits.length?window.__scbCspHits.join('\n'):'None.' },
  storage:{ what:'Keys saved in this browser (names only)', run:async()=>Object.keys(localStorage).sort().join('\n') },
  'clear-lockout':{ what:'Clear the login lockout counters on this browser', run:async()=>{ let n=0; Object.keys(localStorage).filter(k=>k.indexOf('cc_ratelimit_')===0).forEach(k=>{ localStorage.removeItem(k); n++; }); return 'Cleared '+n+' counter(s).'; } },
  'new-backup-codes':{ what:'Preview 10 backup codes (not saved)', run:async()=>generateBackupCodes().join('\n') },
  theme:{ what:'theme dark | light', run:async(a)=>{ if(a!=='dark'&&a!=='light') return 'Use: theme dark   or   theme light'; setTheme(a); return 'Theme set to '+a+' (this browser).'; } },
  lang:{ what:'lang <code>, for example: lang ar', run:async(a)=>{ if(!/^[a-z]{2,3}(-[A-Za-z]+)?$/.test(a||'')) return 'Use: lang es   (en, es, ar, ur, de, ru, zh, hi…)'; setLanguage(a); return 'Language set to '+a+' (this browser).'; } },
  report:{ what:'Copy a test report (checks + checklist)', run:async()=>{ _testCopy(_testReport()); return 'Report copied.'; } },
  'reset-checklist':{ what:'Untick the checklist', run:async()=>{ _testSave({}); renderAdminTestingTab(); return 'Checklist cleared.'; } }
};
async function _runTestCommand(line,outEl){
  const parts=line.trim().split(/\s+/); const name=parts.shift()||'';
  const c=SCB_TEST_CMDS[name];
  outEl.textContent='> '+line+'\n';
  if(!c){ outEl.textContent+='Unknown command. Type help.'; return; }
  try{ outEl.textContent+=await c.run(parts.join(' ')); }
  catch(e){ outEl.textContent+='Failed: '+e.message; }
}

// ── report ──────────────────────────────────────────────────────────────────
function _testReport(){
  const st=_testState(); const L=[];
  L.push('SoCloudyBro test report — '+new Date().toISOString());
  L.push('Account #'+(me&&me.number)+' · '+innerWidth+'x'+innerHeight+' · '+navigator.userAgent);
  if(_testResults.length){ L.push('','Quick checks:'); _testResults.forEach(r=>L.push((r.pass?(r.warn?'WARN ':'PASS '):'FAIL ')+r.name+(r.detail?' — '+r.detail:''))); }
  L.push('','Checklist:');
  SCB_TEST_CHECKLIST.forEach(g=>{ L.push(g.group); g.items.forEach((it,i)=>{ const s=st[g.group+'|'+i]; L.push('  ['+(s==='pass'?'PASS':s==='fail'?'FAIL':'    ')+'] '+it); }); });
  return L.join('\n');
}

// ── the tab ─────────────────────────────────────────────────────────────────
function renderAdminTestingTab(){
  const body=document.getElementById('admin-dashboard-body');
  if(!body) return;
  body.textContent='';
  const st=_testState();
  const wrap=_th('div',{class:'scb-testing',style:'padding:14px;display:flex;flex-direction:column;gap:18px'});

  // 1. quick checks
  const qList=_th('div',{}), qSum=_th('span',{style:'margin-left:10px;font-size:12px;color:var(--muted)'},'Not run yet');
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'1. Quick checks'),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'Run in this browser. Read-only: nothing is written to live data.'),
    _th('div',{},
      _th('button',{class:'btn',onclick:()=>_runQuickTests(qList,qSum)},'▶ Run quick checks'),
      _th('button',{class:'btn btn-ghost',style:'margin-left:8px',onclick:()=>{ if(typeof _launchDiagnostics==='function') _launchDiagnostics(); }},'Full diagnostics'),
      qSum),
    qList));

  // 2. command box
  const out=_th('pre',{class:'scb-test-out',style:'margin:8px 0 0;padding:10px;background:var(--surface2);border-radius:6px;font-size:12px;white-space:pre-wrap;word-break:break-word;max-height:220px;overflow:auto'},'Type help to see the commands.');
  const inp=_th('input',{type:'text',placeholder:'help, whoami, conn, diag, theme dark, lang ar…','aria-label':'Test command',autocomplete:'off',style:'flex:1;min-width:0'});
  const runCmd=()=>{ const v=inp.value.trim(); if(v) _runTestCommand(v,out); };
  inp.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); runCmd(); } };
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'2. Run a command'),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'Safe commands only. They touch this browser, never other people\'s data.'),
    _th('div',{style:'display:flex;gap:8px'},inp,_th('button',{class:'btn',onclick:runCmd},'Run')),
    out));

  // 3. checklist
  const prog=_th('span',{style:'font-size:12px;color:var(--muted);margin-left:8px'});
  const total=SCB_TEST_CHECKLIST.reduce((n,g)=>n+g.items.length,0);
  const updProg=()=>{ const s=_testState(); const v=Object.values(s); prog.textContent=v.filter(x=>x==='pass').length+' passed, '+v.filter(x=>x==='fail').length+' failed, of '+total; };
  const checklist=_th('div',{});
  SCB_TEST_CHECKLIST.forEach(g=>{
    const box=_th('div',{style:'margin-bottom:12px'},_th('div',{style:'font-weight:700;margin-bottom:4px'},g.group));
    g.items.forEach((it,i)=>{
      const key=g.group+'|'+i;
      const btn=_th('button',{class:'btn btn-ghost scb-test-state',type:'button',style:'min-width:64px;padding:4px 8px;font-size:12px','aria-label':'Mark: '+it});
      const paint=()=>{ const s=_testState()[key]; btn.textContent=s==='pass'?'✅ Pass':s==='fail'?'❌ Fail':'Not run'; };
      btn.onclick=()=>{ const s=_testState(); const cur=s[key]; if(cur==='pass') s[key]='fail'; else if(cur==='fail') delete s[key]; else s[key]='pass'; _testSave(s); paint(); updProg(); };
      paint();
      box.appendChild(_th('div',{class:'scb-test-row'},btn,_th('span',{style:'flex:1;min-width:0'},it)));
    });
    checklist.appendChild(box);
  });
  updProg();
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'3. Tester checklist',prog),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'Tap a row: Pass, then Fail, then clear. Saved on this browser for this account.'),
    checklist,
    _th('div',{},
      _th('button',{class:'btn',onclick:()=>_testCopy(_testReport())},'Copy report'),
      _th('button',{class:'btn btn-ghost',style:'margin-left:8px',onclick:()=>{ if(confirm('Clear every tick?')){ _testSave({}); renderAdminTestingTab(); } }},'Clear ticks'))));

  // 4. shell commands
  const cmds=_th('div',{});
  SCB_TEST_COMMANDS.forEach(c=>{
    cmds.appendChild(_th('div',{style:'margin-bottom:8px'},
      _th('div',{style:'font-size:12px;color:var(--muted)'},c.what),
      _th('div',{style:'display:flex;gap:8px;align-items:center'},
        _th('code',{style:'flex:1;min-width:0;padding:6px 8px;background:var(--surface2);border-radius:6px;font-size:12px;word-break:break-all'},c.cmd),
        _th('button',{class:'btn btn-ghost',type:'button',style:'padding:4px 10px;font-size:12px',onclick:()=>_testCopy(c.cmd)},'Copy'))));
  });
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'4. Shell commands (run in the project folder)'),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'These need a computer with the repo. A browser cannot run them. Never paste a real password into a saved file.'),
    cmds));

  body.appendChild(wrap);
}
