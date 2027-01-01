// In-memory stand-in for Firebase compat SDK (app + database + auth). Test-only.
(function(){
  const db={}; const log=[]; const __deny=[]; const __denyW=[]; const __denyL=[];
  const wDenied=p=>__denyW.some(re=>re.test('/'+parts(p).join('/')));
  // Like the published rules: an encrypted game only moves on by one version at a time.
  const badGame=(p,v)=>{ const t='/'+parts(p).join('/'); if(!/\/xg$/.test(t)||!v) return false; const old=getAt(t); return v.v!==(old?old.v+1:1); };
  const rejectW=()=>Promise.reject(Object.assign(new Error('permission_denied'),{code:'PERMISSION_DENIED'})); const listeners=[]; let authUser=null; const authCbs=[];
  const clone=v=>v===undefined?null:JSON.parse(JSON.stringify(v));
  const parts=p=>String(p||'').split('/').filter(Boolean);
  const getAt=(path)=>{let n=db;for(const k of parts(path)){if(n==null||typeof n!=='object')return null;n=n[k];}return n===undefined?null:n;};
  const clean=(o)=>{ if(o&&typeof o==='object'){for(const k of Object.keys(o)){o[k]=clean(o[k]);if(o[k]===null)delete o[k];} if(!Object.keys(o).length)return null;} return o; };
  const setAt=(path,val)=>{const ks=parts(path);if(!ks.length){for(const k in db)delete db[k];Object.assign(db,clone(val)||{});return;}
    let n=db;for(let i=0;i<ks.length-1;i++){if(n[ks[i]]==null||typeof n[ks[i]]!=='object')n[ks[i]]={};n=n[ks[i]];}
    const v=clean(clone(val)); if(v===null)delete n[ks[ks.length-1]]; else n[ks[ks.length-1]]=v;
    // prune empty parents
    for(let i=ks.length-1;i>0;i--){const par=getAt(ks.slice(0,i).join('/'));if(par&&!Object.keys(par).length)setAt(ks.slice(0,i).join('/'),null);else break;}};
  const snap=(path,val)=>({key:parts(path).pop()||null,val:()=>clone(val),exists:()=>val!==null&&val!==undefined,
    child:c=>snap(path+'/'+c,val&&typeof val==='object'&&val[c]!==undefined?val[c]:null),
    forEach:f=>{if(val&&typeof val==='object')for(const k of Object.keys(val)){if(f(snap(path+'/'+k,val[k]))===true)break;}},
    numChildren:()=>val&&typeof val==='object'?Object.keys(val).length:0, hasChildren:()=>!!(val&&typeof val==='object'&&Object.keys(val).length)});
  const fire=()=>listeners.slice().forEach(l=>{const v=l.view();const s=JSON.stringify(v);if(s!==l.last){l.last=s;setTimeout(()=>l.cb(snap(l.path,clone(v))),0);}});
  const rec=(op,path)=>log.push({op,path:'/'+parts(path).join('/'),uid:authUser&&authUser.uid||null});
  let pushN=0; const pushId=()=>'-F'+Date.now().toString(36)+(pushN++).toString(36);
  function mkRef(path,q){q=q||{};
    const view=()=>{let v=clone(getAt(path)); if(v&&typeof v==='object'&&(q.orderBy||q.limitFirst||q.limitLast)){
        let e=Object.entries(v); const key=x=>q.orderBy?(x[1]&&typeof x[1]==='object'?x[1][q.orderBy]:undefined):x[0];
        if(q.equalTo!==undefined)e=e.filter(x=>key(x)===q.equalTo); const cmp=(a,b)=>{const t=v=>v===undefined||v===null?0:typeof v==='number'?1:2;return t(a)-t(b)||(a>b)-(a<b);}; // as the real one: nothing, numbers, text
        if(q.startAt!==undefined)e=e.filter(x=>cmp(key(x),q.startAt)>=0); if(q.endAt!==undefined)e=e.filter(x=>cmp(key(x),q.endAt)<=0);
        if(q.orderBy)e.sort((a,b)=>cmp(key(a),key(b)));
        if(q.limitFirst)e=e.slice(0,q.limitFirst); if(q.limitLast)e=e.slice(-q.limitLast); v=e.length?Object.fromEntries(e):null;} return v;};
    const read=op=>{if(path==='.info/connected')return Promise.resolve(snap(path,true));if(__deny.some(re=>re.test('/'+parts(path).join('/'))))return Promise.reject(Object.assign(new Error('permission_denied'),{code:'PERMISSION_DENIED'}));rec(op+(q.orderBy?'[orderBy '+q.orderBy+(q.equalTo!==undefined?'='+q.equalTo:'')+']':''),path);return Promise.resolve(snap(path,view()));};
    const r={key:parts(path).pop()||null,path,parent:parts(path).length?mkRef(parts(path).slice(0,-1).join('/')):null,
      ref:null,toString:()=>path,
      child:c=>mkRef(path+'/'+c), once:()=>read('read'), get:()=>read('read'),
      set:v=>{if(wDenied(path)||badGame(path,v))return rejectW();rec('write',path);setAt(path,v);fire();return Promise.resolve();},
      update:o=>{if(Object.keys(o||{}).some(k=>wDenied(path+'/'+k)||badGame(path+'/'+k,o[k])))return rejectW();rec('update',path);for(const k of Object.keys(o||{}))setAt(path+'/'+k,o[k]);fire();return Promise.resolve();},
      remove:()=>{if(wDenied(path))return rejectW();rec('remove',path);setAt(path,null);fire();return Promise.resolve();},
      push:v=>{const id=pushId();const c=mkRef(path+'/'+id);if(v===undefined)return c;rec('push',path);setAt(path+'/'+id,v);fire();const p=Promise.resolve();c.then=p.then.bind(p);c.catch=p.catch.bind(p);return c;},
      transaction:async f=>{if(wDenied(path))return rejectW();rec('transaction',path);const nv=f(clone(getAt(path)));if(nv!==undefined){setAt(path,nv);fire();}return {committed:nv!==undefined,snapshot:snap(path,clone(getAt(path)))};},
      on:(ev,cb,err)=>{rec('listen',path);if(__denyL.some(re=>re.test('/'+parts(path).join('/')))){setTimeout(()=>err&&err(Object.assign(new Error('permission_denied'),{code:'PERMISSION_DENIED'})),0);return cb;}const l={path,cb,err,last:undefined,view};listeners.push(l);setTimeout(()=>{l.last=JSON.stringify(view());cb(snap(path,view()));},0);return cb;},
      off:(ev,cb)=>{for(let i=listeners.length-1;i>=0;i--)if(listeners[i].path===path&&(!cb||listeners[i].cb===cb))listeners.splice(i,1);},
      onDisconnect:()=>({set:()=>Promise.resolve(),remove:()=>Promise.resolve(),update:()=>Promise.resolve(),cancel:()=>Promise.resolve()}),
      orderByChild:c=>mkRef(path,{...q,orderBy:c}),equalTo:v=>mkRef(path,{...q,equalTo:v}),startAt:v=>mkRef(path,{...q,startAt:v}),endAt:v=>mkRef(path,{...q,endAt:v}),
      limitToFirst:n=>mkRef(path,{...q,limitFirst:n}),limitToLast:n=>mkRef(path,{...q,limitLast:n}),orderByKey:()=>mkRef(path,q),orderByValue:()=>mkRef(path,q)};
    r.ref=r; return r;}
  const database=()=>({ref:p=>mkRef(p||''),goOnline(){},goOffline(){}});
  database.ServerValue={TIMESTAMP:{'.sv':'timestamp'}};
  const setAuth=u=>{authUser=u;authCbs.forEach(cb=>cb(u));};
  const auth=()=>({get currentUser(){return authUser;},
    onAuthStateChanged:cb=>{authCbs.push(cb);setTimeout(()=>cb(authUser),0);return()=>{}},
    signInAnonymously:async()=>{setAuth({uid:'anon-'+Math.random().toString(36).slice(2),isAnonymous:true,getIdToken:async()=>'anon',providerId:'anonymous'});return {user:authUser};},
    signInWithCustomToken:async t=>{
      let seg=String(t).split('.')[1]||'e30'; seg=seg.replace(/-/g,'+').replace(/_/g,'/'); while(seg.length%4) seg+='=';
      const c=JSON.parse(atob(seg));
      // Tests can set window.__idTokenMinter to hand back a properly signed ID token, as Firebase would.
      setAuth({uid:c.uid,isAnonymous:false,number:c.claims&&c.claims.number,claims:c.claims,getIdToken:async()=>(window.__idTokenMinter?await window.__idTokenMinter(c.uid,c.claims||{}):t)});
      return {user:authUser};},
    signOut:async()=>setAuth(null)});
  window.firebase={apps:[1],initializeApp(){return {}},database,auth,storage:()=>({ref:()=>({put:async()=>({}),getDownloadURL:async()=>''})}),
    app:()=>({})};
  window.__fake={db,log,deny:__deny,denyWrite:__denyW,denyListen:__denyL,
    // As the real service does when a sign-in changes: the listener is dropped and told why.
    dropListeners:re=>{for(let i=listeners.length-1;i>=0;i--)if(re.test('/'+parts(listeners[i].path).join('/'))){const l=listeners.splice(i,1)[0];if(l.err)l.err(Object.assign(new Error('permission_denied'),{code:'PERMISSION_DENIED'}));}},seed:(o)=>{for(const k of Object.keys(o))setAt(k,o[k]);},get:getAt,reset:()=>{log.length=0;},setAuth,
    reads:()=>log.filter(x=>x.op.startsWith('read')||x.op==='listen')};
})();
