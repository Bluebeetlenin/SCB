/* ===== CONTENT GUARD (Dec 18 2026) =====================================
   Blocks unsafe code, data and files before they are sent, and hides them when
   they arrive. The app already escapes everything it shows; this is a second
   wall. Pure scanners first (scbScanText, scbScanFile, scbScanIncoming), then
   the wrappers. Loaded last so it can wrap earlier functions.
   A block is reported to the Worker (/security-incident). Five in ten minutes
   raise an alert for the owner, who decides about a lockdown (js/safety/lockdown.js). */
const SCB_BAD_EXT=['exe','dll','bat','cmd','com','scr','pif','msi','msp','jar','apk','ipa','app','dmg','pkg','deb','rpm','vbs','vbe','js','mjs','jse','wsf','wsh','ps1','psm1','sh','bash','zsh','lnk','hta','cpl','reg','html','htm','xhtml','svg','swf','iso','img','appx','msix','docm','xlsm','pptm','php','py','pl','rb'];
const SCB_IMG_EXT=['png','jpg','jpeg','gif','webp','bmp','ico','avif','heic'];
const SCB_GUARD_WHY={
  script:'it contains a script', 'embedded-element':'it contains embedded page code', 'event-handler':'it contains code that would run on its own',
  'script-url':'it contains a script link', 'data-url':'it contains an embedded page', srcdoc:'it contains an embedded page', 'embedded-payload':'it contains a huge hidden block of data',
  'too-long':'it is far too long', 'bad-extension':'that file type can run code', 'double-extension':'the file name hides its real type', 'spoofed-name':'the file name is disguised',
  'bad-type':'that file type can run code', 'looks-like-program':'the file is a program', 'looks-like-page':'the file contains page code', 'type-mismatch':'the file is not what its name says', 'bad-url':'it contains an unsafe link', 'bad-keys':'it contains unsafe data'
};
function _scbNorm(s){
  s=String(s==null?'':s);
  try{ s=s.normalize('NFKC'); }catch(e){}
  s=s.replace(/[\u200B-\u200F\u2028-\u202E\u2060\uFEFF\u00AD]/g,'');
  s=s.replace(/&#x([0-9a-f]+);?/gi,(m,h)=>String.fromCharCode(parseInt(h,16)||32)).replace(/&#(\d+);?/g,(m,d)=>String.fromCharCode(+d||32));
  s=s.replace(/&(lt|gt|colon|quot|apos|tab|newline);/gi,(m,n)=>({lt:'<',gt:'>',colon:':',quot:'"',apos:"'",tab:' ',newline:' '})[n.toLowerCase()]);
  if(/%[0-9a-f]{2}/i.test(s)){ try{ s=decodeURIComponent(s.replace(/%(?![0-9a-f]{2})/gi,'%25')); }catch(e){} }
  return s;
}
// A regex cannot tell where a tag ends when a quoted value holds a ">", so tags
// are also read by the browser's own parser. A DOMParser document is inert:
// nothing in it runs or loads. Tags are renamed first so that no element changes
// how the text after it is read, and the text is also tried as if it sat inside
// a quoted value. Returns a rule code, or null.
function _scbParsedThreat(text){
  if(!/<[a-z]/i.test(text)||typeof DOMParser==='undefined') return null;
  const flat=text.replace(/<(\/?)(?=[a-z])/gi,'<$1x-').replace(/<(?=[!?]|\/(?![a-z]))/gi,'<x-c ');
  for(const lead of ['','<x-lead a="',"<x-lead a='"]){
    // The closing characters finish a tag the text leaves open.
    const doc=new DOMParser().parseFromString(lead+flat+'"\'>','text/html');
    for(const el of doc.getElementsByTagName('*')){
      if(el.localName==='x-lead') continue;
      for(const a of el.attributes){
        if(/^on[a-z]{3,}$/.test(a.name)) return 'event-handler';
        if(a.name==='srcdoc') return 'srcdoc';
        if(!/^(href|src|action|formaction|xlink:href|data|poster|background)$/.test(a.name)) continue;
        const v=a.value.replace(/[\u0000-\u0020]/g,'');
        if(/^(javascript|vbscript):/i.test(v)) return 'script-url';
        if(/^data:(text\/html|application\/(x-)?javascript|text\/javascript|image\/svg\+xml)/i.test(v)) return 'data-url';
      }
    }
  }
  return null;
}
// Text: returns {ok:true} or {ok:false, code, reason}
function scbScanText(text){
  const raw=String(text==null?'':text);
  if(raw.length>200000) return {ok:false,code:'too-long',reason:SCB_GUARD_WHY['too-long']};
  const s=_scbNorm(raw);
  const rules=[
    ['script',/<\s*script\b/i],
    ['embedded-element',/<\s*\/?\s*(iframe|object|embed|applet|frame|frameset|meta|base|form|link|style|template|noscript)\b/i],
    ['event-handler',/<[a-z][^>]{0,400}[\s\/"']on[a-z]{3,20}\s*=/i],
    ['script-url',/(?:javascript|vbscript)\s*:\s*(?:[a-z_$.]*\s*[(=]|void|alert|eval|document|window|fetch|location|import|top|self|this)/i],
    ['data-url',/data\s*:\s*(?:text\/html|application\/(?:x-)?javascript|text\/javascript|image\/svg\+xml)/i],
    ['srcdoc',/\bsrcdoc\s*=/i],
    ['embedded-payload',/[A-Za-z0-9+\/]{4000,}={0,2}/]
  ];
  for(const [code,re] of rules){ if(re.test(s)) return {ok:false,code,reason:SCB_GUARD_WHY[code]}; }
  // Both forms: decoding an entity can move where a quoted value ends.
  const parsed=_scbParsedThreat(raw)||(s!==raw?_scbParsedThreat(s):null);
  if(parsed) return {ok:false,code:parsed,reason:SCB_GUARD_WHY[parsed]};
  return {ok:true};
}
function _scbExtOf(name){ const m=/\.([a-z0-9]{1,8})$/i.exec(String(name||'')); return m?m[1].toLowerCase():''; }
// File names: returns {ok} or {ok:false, code, reason}
function scbScanFileName(name){
  const n=String(name||'');
  if(/[\u202A-\u202E\u2066-\u2069\u0000-\u001F]/.test(n)) return {ok:false,code:'spoofed-name',reason:SCB_GUARD_WHY['spoofed-name']};
  const parts=n.toLowerCase().split('.').slice(1);
  if(parts.length&&SCB_BAD_EXT.includes(parts[parts.length-1])) return {ok:false,code:'bad-extension',reason:SCB_GUARD_WHY['bad-extension']};
  if(parts.slice(0,-1).some(p=>SCB_BAD_EXT.includes(p))) return {ok:false,code:'double-extension',reason:SCB_GUARD_WHY['double-extension']};
  return {ok:true};
}
function _scbBytesLookLike(bytes){
  const a=bytes, s=Array.from(a.slice(0,16));
  const at=(i,...v)=>v.every((x,k)=>s[i+k]===x);
  if(at(0,0x4D,0x5A)) return 'program';                                // MZ: Windows program
  if(at(0,0x7F,0x45,0x4C,0x46)) return 'program';                     // ELF
  if(at(0,0xCA,0xFE,0xBA,0xBE)||at(0,0xFE,0xED,0xFA,0xCE)||at(0,0xFE,0xED,0xFA,0xCF)||at(0,0xCF,0xFA,0xED,0xFE)||at(0,0xCE,0xFA,0xED,0xFE)) return 'program';
  if(at(0,0x23,0x21)) return 'program';                                // #! script
  let t=''; for(let i=0;i<Math.min(a.length,1024);i++) t+=String.fromCharCode(a[i]);
  const head=t.replace(/^\uFEFF|^\xEF\xBB\xBF/,'').replace(/^[\s\0]+/,'');
  if(/^<\?php/i.test(head)||/^<\s*(!doctype\s+html|html|script|svg|\?xml|iframe|body|head)\b/i.test(head)||/<\s*script\b/i.test(t)) return 'page';
  if(at(0,0x89,0x50,0x4E,0x47)||at(0,0xFF,0xD8,0xFF)||at(0,0x47,0x49,0x46,0x38)||at(0,0x42,0x4D)||at(0,0x00,0x00,0x01,0x00)||(at(0,0x52,0x49,0x46,0x46)&&s[8]===0x57&&s[9]===0x45)||(s[4]===0x66&&s[5]===0x74&&s[6]===0x79&&s[7]===0x70)) return 'image';
  return 'other';
}
// A File or Blob (needs .name, .type, .slice). Reads the first kilobyte only.
async function scbScanFile(file){
  if(!file) return {ok:false,code:'bad-type',reason:SCB_GUARD_WHY['bad-type']};
  const nm=scbScanFileName(file.name); if(!nm.ok) return nm;
  const type=String(file.type||'').toLowerCase();
  if(/html|javascript|ecmascript|x-msdownload|x-msdos-program|x-sh\b|x-shellscript|x-executable|x-dosexec|svg|java-archive|vnd\.android/.test(type)) return {ok:false,code:'bad-type',reason:SCB_GUARD_WHY['bad-type']};
  let kind='other';
  try{ const buf=await file.slice(0,1024).arrayBuffer(); kind=_scbBytesLookLike(new Uint8Array(buf)); }catch(e){}
  if(kind==='program') return {ok:false,code:'looks-like-program',reason:SCB_GUARD_WHY['looks-like-program']};
  if(kind==='page') return {ok:false,code:'looks-like-page',reason:SCB_GUARD_WHY['looks-like-page']};
  const claimsImage=type.startsWith('image/')||SCB_IMG_EXT.includes(_scbExtOf(file.name));
  if(claimsImage&&kind!=='image'&&file.size>0) return {ok:false,code:'type-mismatch',reason:SCB_GUARD_WHY['type-mismatch']};
  return {ok:true};
}
// A message (or any record) that arrived from the database. Returns {ok} or {ok:false, code, reason}.
function scbScanIncoming(m){
  if(!m||typeof m!=='object') return {ok:true};
  let budget=4000;
  const walk=(v,key,depth)=>{
    if(--budget<0||depth>8) return {ok:false,code:'bad-keys',reason:SCB_GUARD_WHY['bad-keys']};
    if(v&&typeof v==='object'){
      for(const k of Object.keys(v)){
        if(k==='__proto__'||k==='constructor'||k==='prototype') return {ok:false,code:'bad-keys',reason:SCB_GUARD_WHY['bad-keys']};
        const r=walk(v[k],k,depth+1); if(!r.ok) return r;
      }
      return {ok:true};
    }
    if(typeof v!=='string') return {ok:true};
    if(/^(url|gifurl|src|href|link)$/i.test(key||'')&&/^\s*[a-z][a-z0-9+.-]*:/i.test(v)&&!/^\s*(https?:|blob:|data:image\/(png|jpe?g|gif|webp);base64,)/i.test(v)) return {ok:false,code:'bad-url',reason:SCB_GUARD_WHY['bad-url']};
    if(/^(name|filename)$/i.test(key||'')&&/\.[a-z0-9]{1,8}$/i.test(v)){ const r=scbScanFileName(v); if(!r.ok) return r; }
    let t=v; if(key==='text'||key==='snippet'||key==='caption'){ try{ if(typeof dec==='function') t=dec(v)||v; }catch(e){} }
    return scbScanText(t);
  };
  return walk(m,'',0);
}
// What is shown in place of a blocked message. Nothing is copied over as it
// came: each value is rebuilt as a plain id or number.
function _scbBlockedStub(m){
  const id=v=>typeof v==='string'||typeof v==='number'?scbSafeId(v):undefined;
  const num=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^\d{1,15}$/.test(v)?Number(v):0;
  const x=m&&typeof m==='object'?m:{};
  const out={id:id(x.id),from:num(x.from),time:num(x.time),text:'\u26D4 Blocked: this message contained unsafe content.',scbBlocked:true};
  // A list that is already all numbers is kept as the same array, so read receipts still save.
  if(Array.isArray(x.seen)) out.seen=x.seen.every(n=>typeof n==='number'&&Number.isFinite(n))?x.seen:x.seen.map(num).filter(Boolean);
  if(x.channelId) out.channelId=id(x.channelId);
  return out;
}
// -- reporting --------------------------------------------------------------
const _scbReported={};
function scbReportIncident(kind,reason,id){
  try{
    const k=kind+':'+(id||reason); const now=Date.now();
    if(_scbReported[k]&&now-_scbReported[k]<60000) return; _scbReported[k]=now;
    if(typeof me==='undefined'||!me||!me.number||typeof _parentWorker!=='function') return;
    _parentWorker('security-incident',{kind:String(kind).slice(0,40),reason:String(reason||'').slice(0,120)}).catch(()=>{});
  }catch(e){}
}
function _scbBlockedToast(what,res,done){
  try{ if(typeof showToast==='function') showToast('Blocked','That '+what+' was not '+(done||'sent')+' because '+(res.reason||'it looks unsafe')+'.'); }catch(e){}
}
// -- wrappers ---------------------------------------------------------------
(function(){
  if(typeof sendMsg==='function'){
    const _orig=sendMsg;
    sendMsg=function(gifUrl){
      const g=(typeof gifUrl==='string')?gifUrl:null;
      const input=document.getElementById('msg-input'); const txt=g||(input&&input.value)||'';
      const r=g?scbScanIncoming({gifUrl:g}):scbScanText(txt);
      if(!r.ok){ _scbBlockedToast('message',r); scbReportIncident('message:'+r.code,r.reason); return; }
      return _orig.apply(this,arguments);
    };
  }
  // Edits change what others see, so they pass the same check as new messages.
  const guardFields=(ids,what,kind,run)=>function(){
    for(const id of ids){
      const el=document.getElementById(id); const r=scbScanText((el&&el.value)||'');
      if(!r.ok){ _scbBlockedToast(what,r,'saved'); scbReportIncident(kind+':'+r.code,r.reason); return; }
    }
    return run.apply(this,arguments);
  };
  if(typeof saveEditMsg==='function') saveEditMsg=guardFields(['msg-input'],'edit','edit',saveEditMsg);
  if(typeof saveProfile==='function') saveProfile=guardFields(['edit-name','edit-bio','edit-status'],'profile','profile',saveProfile);
  if(typeof uploadAndSendFile==='function'){
    const _origUp=uploadAndSendFile;
    uploadAndSendFile=function(file){
      const args=arguments, self=this;
      return scbScanFile(file).then(r=>{
        if(!r.ok){ _scbBlockedToast('file',r); scbReportIncident('file:'+r.code,r.reason); return; }
        return _origUp.apply(self,args);
      });
    };
  }
  if(typeof renderMessages==='function'){
    const _origRender=renderMessages;
    renderMessages=function(msgs){
      const safe=(msgs||[]).map(m=>{
        const r=scbScanIncoming(m);
        if(r.ok) return m;
        scbReportIncident('incoming:'+r.code,r.reason,m&&m.id);
        return _scbBlockedStub(m);
      });
      return _origRender.call(this,safe);
    };
  }
})();
