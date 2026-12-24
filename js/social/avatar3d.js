// The 3D avatar: what it can wear, how it is built, and the screen to edit or
// view one. The choices are saved as users/<n>/avatar3d; a snapshot becomes the
// ordinary profile picture, so it shows everywhere pictures already do.

const AV_SKINS=['#f6d3bd','#eab595','#d29a73','#b57a52','#8d5a3b','#5f3b28'];
const AV_HAIR_COLOURS=['#1b1512','#4a2f20','#8a5a2b','#d9a441','#b7442c','#9aa0a6','#e9e4da','#5a52d5','#d6478f'];
const AV_CLOTH=['#5a52d5','#2563c9','#0f8a7e','#2f8a3e','#e0a21b','#d96a1c','#c22f3b','#c0407f','#26292f','#f1efe9'];
const AV_BG=['#dcd9fb','#cfe6fb','#cdeee3','#fbe7c2','#fbd5dc','#2a2f3a','#1f2a4a','#f4f4f6'];
const AV_CHOICES={
  hair:{short:'Short',long:'Long',bun:'Bun',curly:'Curly',mohawk:'Mohawk',ponytail:'Ponytail',none:'None',hijab:'Hijab',turban:'Turban'},
  face:{smile:'Smile',grin:'Grin',calm:'Calm',wink:'Wink',wow:'Surprised'},
  top:{tee:'T-shirt',hoodie:'Hoodie',suit:'Suit',dress:'Dress',jersey:'Jersey',robe:'Long robe'},
  bottom:{jeans:'Trousers',shorts:'Shorts',skirt:'Skirt'},
  hat:{none:'None',cap:'Cap',beanie:'Beanie',crown:'Crown',party:'Party hat',santa:'Santa hat',tophat:'Top hat'},
  glasses:{none:'None',round:'Round',square:'Square',shades:'Sunglasses'},
  pose:{stand:'Stand',wave:'Wave',peace:'Peace',thumbs:'Thumbs up',crossed:'Arms crossed',hips:'Hands on hips',dance:'Dance',sit:'Sit'}
};
// Wearables can be combined.
const AV_WEAR={headphones:'Headphones',scarf:'Scarf',necklace:'Necklace',watch:'Watch',backpack:'Backpack',cape:'Cape',wings:'Wings'};
const AV_COLOUR_KEYS={skin:AV_SKINS,hairColor:AV_HAIR_COLOURS,eyes:['#3a2416','#2f6fb0','#3f7d4a','#6b6f75','#1a1a1a'],topColor:AV_CLOTH,bottomColor:AV_CLOTH,accent:AV_CLOTH,bg:AV_BG};
const AV_DEFAULT={skin:1,hair:'short',hairColor:1,eyes:0,face:'smile',top:'tee',topColor:0,bottom:'jeans',bottomColor:8,accent:4,hat:'none',glasses:'none',wear:[],pose:'stand',bg:0};

// Someone else's saved choices are data, so only known values get through.
function avatarConfig(raw){
  const out=Object.assign({},AV_DEFAULT,{wear:[]});
  if(!raw || typeof raw!=='object') return out;
  Object.entries(AV_CHOICES).forEach(([k,set])=>{ if(typeof raw[k]==='string' && Object.prototype.hasOwnProperty.call(set,raw[k])) out[k]=raw[k]; });
  Object.entries(AV_COLOUR_KEYS).forEach(([k,set])=>{ const i=raw[k]; if(Number.isInteger(i) && i>=0 && i<set.length) out[k]=i; });
  const wear=Array.isArray(raw.wear)?raw.wear:Object.values(raw.wear||{});
  out.wear=Object.keys(AV_WEAR).filter(w=>wear.includes(w));
  return out;
}

// Arm angles: raise = out to the side, fwd = to the front; bend* = at the elbow.
const AV_POSES={
  stand:{l:{raise:.22},r:{raise:.22}},
  wave:{l:{raise:.22},r:{raise:2.15,bendOut:.75}},
  peace:{l:{raise:.22},r:{raise:.55,fwd:.35,bendOut:1.9,fingers:true}},
  thumbs:{l:{raise:.22},r:{raise:.25,fwd:.9,bendFwd:.75,thumb:true}},
  crossed:{l:{raise:.3,fwd:.55,bendOut:-1.75},r:{raise:.3,fwd:.75,bendOut:-1.75}},
  hips:{l:{raise:.85,bendOut:-1.75},r:{raise:.85,bendOut:-1.75}},
  dance:{l:{raise:1.25,bendOut:1.2},r:{raise:2.4,bendOut:.3},legs:.28},
  sit:{l:{raise:.25,fwd:.55,bendFwd:.5},r:{raise:.25,fwd:.55,bendFwd:.5},sit:true}
};

function buildAvatarParts(raw){
  const c=avatarConfig(raw);
  const skin=AV_SKINS[c.skin], hair=AV_HAIR_COLOURS[c.hairColor], top=AV_CLOTH[c.topColor], bot=AV_CLOTH[c.bottomColor], acc=AV_CLOTH[c.accent];
  const eye=AV_COLOUR_KEYS.eyes[c.eyes], dark='#22242a', gold='#e8b931', white='#f7f5f0';
  const pose=AV_POSES[c.pose], parts=[];
  const add=(key,build,color,matrices,gloss)=>parts.push({key,build,color,gloss,m:m4Chain(...matrices)});
  const ball=(color,x,y,z,sx,sy,sz,base=[],gloss)=>add('ball',()=>shapeSphere(1),color,[...base,m4Move(x,y,z),m4Scale(sx,sy===undefined?sx:sy,sz===undefined?sx:sz)],gloss);
  const cap=(to,color,x,y,z,sx,sy,sz,base=[],turns=[])=>add('cap'+to,()=>shapeSphere(to),color,[...base,m4Move(x,y,z),...turns,m4Scale(sx,sy,sz)]);
  const pill=(r,len,color,base)=>add('pill'+r+'_'+len,()=>shapeCapsule(r,len),color,base);
  const tube=(t,b,h,color,base,gloss)=>add('tube'+t+'_'+b+'_'+h,()=>shapeTube(t,b,h),color,base,gloss);
  const ring=(t,arc,color,base,gloss)=>add('ring'+t+'_'+arc,()=>shapeRing(t,arc),color,base,gloss);
  const box=(color,x,y,z,w,h,d,base=[],turns=[],gloss)=>add('box',shapeBox,color,[...base,m4Move(x,y,z),...turns,m4Scale(w,h,d)],gloss);

  const drop=pose.sit?-.42:0;                    // sitting lowers the whole body
  const body=[m4Move(0,drop,0)];
  const long=c.top==='dress'||c.top==='robe';

  // -- legs ---------------------------------------------------------------
  [-1,1].forEach(side=>{
    const bare=c.bottom==='shorts'||c.bottom==='skirt'||c.top==='dress';
    const hip=[...body,m4Move(side*.21,1.12,0), m4Turn('z',side*(pose.legs||0)), m4Turn('x',pose.sit?-1.5:0)];
    pill(.17,.22,c.bottom==='skirt'||c.top==='dress'?skin:bot,[...hip,m4Move(0,-.24,0)]);
    const knee=[...hip,m4Move(0,-.5,0), m4Turn('x',pose.sit?1.5:0)];
    pill(.145,.24,bare?skin:bot,[...knee,m4Move(0,-.22,0)]);
    ball(dark,0,-.52,.07,.18,.12,.27,knee,.25);
  });
  if(pose.sit){
    tube(.55,.55,.14,'#8a5a3b',[m4Move(0,.5,-.12)]);
    tube(.1,.14,.5,'#6b4630',[m4Move(0,.25,-.12)]);
    tube(.42,.45,.07,'#6b4630',[m4Move(0,.035,-.12)]);
  }
  if(c.bottom==='skirt' && !long) tube(.38,.62,.45,bot,[...body,m4Move(0,.95,0)]);

  // -- torso --------------------------------------------------------------
  pill(.42,.42,top,[...body,m4Move(0,1.52,0),m4Scale(1,1,.78)]);
  if(c.top==='dress') tube(.4,.78,.75,top,[...body,m4Move(0,.95,0),m4Scale(1,1,.85)]);
  if(c.top==='robe') tube(.42,.6,1.2,top,[...body,m4Move(0,.82,0),m4Scale(1,1,.8)]);
  if(c.top==='hoodie'){
    ring(.3,1,top,[...body,m4Move(0,1.96,-.06),m4Turn('x',1.35),m4Scale(.34,.34,.34)]);
    box(top,0,1.3,.33,.46,.24,.08,body);
    [-1,1].forEach(s=>pill(.02,.22,white,[...body,m4Move(s*.09,1.72,.36)]));
  }
  if(c.top==='suit'){
    box(white,0,1.72,.3,.2,.42,.08,body);
    [-1,1].forEach(s=>box(top,s*.14,1.74,.34,.1,.44,.04,body,[m4Turn('z',s*.32)],.15));
    box(acc,0,1.63,.36,.08,.34,.03,body);
  }
  if(c.top==='jersey'){
    ring(.09,1,acc,[...body,m4Move(0,1.55,0),m4Turn('x',Math.PI/2),m4Scale(.43,.34,.43)]);
    box(white,0,1.36,.33,.06,.22,.03,body);
  }
  tube(.13,.15,.2,skin,[...body,m4Move(0,2.02,0)]);

  // -- arms ---------------------------------------------------------------
  [['l',-1],['r',1]].forEach(([k,side])=>{
    const a=pose[k];
    const shoulder=[...body,m4Move(side*.47,1.83,0), m4Turn('z',side*(a.raise||0)), m4Turn('x',-(a.fwd||0))];
    const sleeve=c.top==='tee'||c.top==='jersey'||c.top==='dress';
    pill(.135,.24,top,[...shoulder,m4Move(0,-.2,0)]);
    const elbow=[...shoulder,m4Move(0,-.43,0), m4Turn('z',side*(a.bendOut||0)), m4Turn('x',-(a.bendFwd||0))];
    pill(.115,.24,sleeve?skin:top,[...elbow,m4Move(0,-.18,0)]);
    ball(skin,0,-.43,0,.13,.14,.11,elbow);
    if(a.fingers) [-1,1].forEach(f=>pill(.035,.14,skin,[...elbow,m4Move(f*.05,-.6,0),m4Turn('z',f*.28)]));
    if(a.thumb) pill(.045,.1,skin,[...elbow,m4Move(0,-.42,.14),m4Turn('x',Math.PI/2)]);
    if(k==='l' && c.wear.includes('watch')){
      tube(.128,.128,.09,dark,[...elbow,m4Move(0,-.3,0)],.3);
      ball(acc,0,-.3,.12,.07,.07,.03,elbow,.4);
    }
  });

  // -- head ---------------------------------------------------------------
  const head=[...body,m4Move(0,2.62,0)];
  ball(skin,0,0,0,.6,.62,.58,head);
  [-1,1].forEach(s=>ball(skin,s*.58,-.03,0,.09,.13,.07,head));
  [-1,1].forEach(s=>{
    if(c.face==='wink' && s===1){ ring(.16,.5,dark,[...head,m4Move(s*.2,.04,.565),m4Scale(.09,.07,.09)]); return; }
    const big=c.face==='wow'?1.25:1;
    ball(white,s*.2,.05,.52,.11*big,.12*big,.07,head,.3);
    ball(eye,s*.2,.045,.575,.065*big,.075*big,.035,head,.6);
    ball(white,s*.2+.025,.085,.61,.018,.018,.012,head,.8);
    box(hair,s*.21,.22+(c.face==='wow'?.05:0),.54,.19,.035,.05,head,[m4Turn('z',-s*.08)]);
  });
  ball(skin,0,-.08,.58,.065,.06,.06,head);
  const lip='#9b3b3b';
  if(c.face==='grin'){ cap(.5,'#5a1d1d',0,-.22,.5,.17,.13,.09,head,[m4Turn('x',Math.PI)]); box(white,0,-.235,.575,.22,.04,.03,head); }
  else if(c.face==='wow') ball('#5a1d1d',0,-.27,.52,.08,.1,.05,head);
  else if(c.face==='calm') box(lip,0,-.25,.545,.2,.028,.03,head);
  else ring(.13,.42,lip,[...head,m4Move(0,-.16,.545),m4Turn('z',Math.PI*1.08),m4Scale(.15,.12,.12)]);

  // -- hair and head cover --------------------------------------------------
  const covered=c.hair==='hijab'||c.hair==='turban';
  const scalp=()=>cap(.52,hair,0,.03,-.015,.635,.65,.62,head,[m4Turn('x',-.42)]);
  if(c.hair==='short') scalp();
  if(c.hair==='long'){ scalp(); ball(hair,0,-.22,-.24,.66,.72,.42,head); [-1,1].forEach(s=>pill(.14,.55,hair,[...head,m4Move(s*.53,-.32,-.04)])); }
  if(c.hair==='bun'){ scalp(); ball(hair,0,.68,-.14,.24,.22,.24,head); }
  if(c.hair==='ponytail'){ scalp(); ball(acc,0,.28,-.6,.11,.11,.11,head); pill(.15,.5,hair,[...head,m4Move(0,-.04,-.7),m4Turn('x',.35)]); }
  if(c.hair==='curly'){
    scalp();
    for(let i=0;i<42;i++){
      const y=1-(i/41)*1.25, r=Math.sqrt(Math.max(0,1-y*y)), th=i*2.39996;
      const x=Math.cos(th)*r, z=Math.sin(th)*r;
      if(z>.45 && y<.62) continue;                // keep the face clear
      ball(hair,x*.6,y*.6+.06,z*.58-.03,.17,.17,.17,head);
    }
  }
  if(c.hair==='mohawk') for(let i=0;i<8;i++){ const a=-.55+i*.34; box(hair,0,Math.cos(a)*.66,-Math.sin(a)*.62,.14,.24,.16,head,[m4Turn('x',-a)]); }
  if(c.hair==='hijab'){
    cap(.56,acc,0,.02,-.03,.67,.69,.66,head,[m4Turn('x',-.5)]);
    ball(acc,0,-.12,-.17,.66,.72,.52,head);
    ring(.14,.62,acc,[...head,m4Move(0,-.04,.36),m4Turn('z',-.38),m4Scale(.53,.6,.53)]);
    tube(.3,.62,.5,acc,[...head,m4Move(0,-.66,-.06),m4Scale(1,1,.85)]);
  }
  if(c.hair==='turban'){
    cap(.5,acc,0,.16,-.02,.66,.66,.64,head,[m4Turn('x',-.22)]);
    [[.34,.12],[.47,-.12],[.58,.1]].forEach(([y,tilt],i)=>ring(.17,1,acc,[...head,m4Move(0,y,-.04),m4Turn('z',tilt),m4Turn('x',Math.PI/2-.2),m4Scale(.56-i*.11,.56-i*.11,.56-i*.11)]));
    ball(gold,0,.45,.55,.07,.09,.05,head,.7);
  }

  // -- hats ---------------------------------------------------------------
  if(!covered && c.hat!=='none'){
    const tall=c.hair==='mohawk'||c.hair==='bun'||c.hair==='curly'?.1:0;
    const h=[...head,m4Move(0,tall,0)];
    if(c.hat==='cap'){ cap(.45,acc,0,.16,-.01,.65,.6,.64,h,[m4Turn('x',-.18)]); box(acc,0,.4,.68,.62,.06,.42,h,[m4Turn('x',.12)]); }
    if(c.hat==='beanie'){ cap(.5,acc,0,.14,-.02,.66,.68,.64,h,[m4Turn('x',-.25)]); ring(.12,1,white,[...h,m4Move(0,.28,-.02),m4Turn('x',Math.PI/2-.25),m4Scale(.62,.62,.62)]); ball(white,0,.84,-.18,.14,.14,.14,h); }
    if(c.hat==='crown'){ tube(.4,.38,.2,gold,[...h,m4Move(0,.64,0)],.6); for(let i=0;i<6;i++){ const a=i*Math.PI/3; tube(.001,.09,.22,gold,[...h,m4Move(Math.sin(a)*.34,.84,Math.cos(a)*.34)],.6); } ball(acc,0,.64,.41,.07,.07,.04,h,.8); }
    if(c.hat==='party'){ tube(.02,.3,.7,acc,[...h,m4Move(.12,.9,0),m4Turn('z',-.2)]); ball(white,.2,1.26,0,.1,.1,.1,h); }
    if(c.hat==='santa'){ tube(.1,.46,.62,'#c4202c',[...h,m4Move(.08,.84,-.04),m4Turn('z',-.38)]); ring(.17,1,white,[...h,m4Move(0,.5,0),m4Turn('x',Math.PI/2),m4Scale(.5,.5,.5)]); ball(white,.34,1.1,-.04,.13,.13,.13,h); }
    if(c.hat==='tophat'){ tube(.55,.55,.06,dark,[...h,m4Move(0,.56,0)],.2); tube(.36,.33,.62,dark,[...h,m4Move(0,.88,0)],.2); tube(.345,.34,.12,acc,[...h,m4Move(0,.66,0)]); }
  }
  // -- glasses ------------------------------------------------------------
  if(c.glasses!=='none'){
    [-1,1].forEach(s=>{
      const at=[...head,m4Move(s*.2,.045,.64)];
      if(c.glasses==='round') ring(.13,1,dark,[...at,m4Scale(.15,.15,.15)],.4);
      if(c.glasses==='square') [[0,.11,.3,.028],[0,-.11,.3,.028],[-.15,0,.028,.22],[.15,0,.028,.22]].forEach(([x,y,w,h])=>box(dark,x,y,0,w,h,.03,at));
      if(c.glasses==='shades') ball('#15171c',0,0,0,.17,.125,.03,at,.9);
      pill(.014,.5,dark,[...head,m4Move(s*.47,.07,.36),m4Turn('y',-s*.55),m4Turn('x',Math.PI/2)]);
    });
    box(dark,0,.075,.66,.1,.025,.02,head);
  }
  // -- wearables ----------------------------------------------------------
  if(c.wear.includes('headphones')){
    ring(.055,.5,dark,[...head,m4Move(0,.04,0),m4Scale(.68,.73,.68)]);
    [-1,1].forEach(s=>{ ball(dark,s*.66,-.02,0,.13,.2,.18,head,.4); ball(acc,s*.76,-.02,0,.05,.11,.1,head,.4); });
  }
  if(c.wear.includes('scarf')){
    ring(.3,1,acc,[...body,m4Move(0,2,0),m4Turn('x',Math.PI/2),m4Scale(.25,.25,.25)]);
    box(acc,.14,1.72,.36,.15,.5,.06,body,[m4Turn('z',.1)]);
  }
  if(c.wear.includes('necklace')){
    ring(.06,.5,gold,[...body,m4Move(0,1.93,.33),m4Turn('z',Math.PI),m4Scale(.2,.25,.2)],.8);
    ball(gold,0,1.67,.36,.06,.07,.04,body,.8);
  }
  if(c.wear.includes('backpack')){
    pill(.3,.3,acc,[...body,m4Move(0,1.48,-.46),m4Scale(1,1,.7)]);
    [-1,1].forEach(s=>box(acc,s*.27,1.68,.32,.08,.46,.05,body,[m4Turn('z',-s*.08)]));
  }
  if(c.wear.includes('cape')){
    box(acc,0,1.12,-.5,.95,1.5,.05,body,[m4Turn('x',.2)]);
    ball(gold,.3,1.92,.24,.07,.07,.05,body,.8); ball(gold,-.3,1.92,.24,.07,.07,.05,body,.8);
  }
  if(c.wear.includes('wings')) [-1,1].forEach(s=>[[.62,1.98,.55,.2,.6],[.6,1.66,.46,.15,.2],[.52,1.4,.34,.11,-.25]].forEach(([x,y,w,h,a])=>
    ball(white,0,0,0,w,h,.05,[...body,m4Move(s*x,y,-.42),m4Turn('z',s*a)],.2)));
  return parts;
}

// -- PICTURES ---------------------------------------------------------------------
const AV_FULL={height:1.7,distance:7.4}, AV_HEAD={height:2.45,distance:3.9};
// A square head-and-shoulders picture as a data: URL, or null without WebGL.
function avatarSnapshot(config){
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=160;
  const r=createAvatarRenderer(canvas);
  if(!r) return null;
  const c=avatarConfig(config), sit=c.pose==='sit';
  r.draw(buildAvatarParts(c), {yaw:-.18, height:AV_HEAD.height-(sit?.42:0), distance:AV_HEAD.distance}, AV_BG[c.bg]);
  const url=canvas.toDataURL('image/jpeg',.86);
  r.lose();
  return url;
}

// -- EDITOR AND VIEWER -------------------------------------------------------------
let _av3d=null;   // {config, renderer, yaw, zoom, tab, editing, parts, frame}
const AV_TABS={
  Body:[['colour','skin','Skin'],['choice','face','Face'],['colour','eyes','Eyes'],['colour','bg','Background']],
  Hair:[['choice','hair','Style'],['colour','hairColor','Hair colour'],['colour','accent','Cover and accent colour']],
  Clothes:[['choice','top','Top'],['colour','topColor','Top colour'],['choice','bottom','Bottom'],['colour','bottomColor','Bottom colour']],
  Extras:[['choice','hat','Hat'],['choice','glasses','Glasses'],['wear','wear','Wearables'],['colour','accent','Accent colour']],
  Pose:[['choice','pose','Pose']]
};
function _avDraw(){
  if(!_av3d || !_av3d.renderer) return;
  const base=_av3d.zoom?AV_HEAD:AV_FULL;
  _av3d.renderer.draw(_av3d.parts, {yaw:_av3d.yaw, height:base.height-(_av3d.zoom&&_av3d.config.pose==='sit'?.42:0), distance:base.distance}, AV_BG[_av3d.config.bg]);
}
// Drawing only when something changes keeps phones cool.
function _avQueue(){
  if(!_av3d || _av3d.frame) return;
  _av3d.frame=requestAnimationFrame(()=>{ if(_av3d){ _av3d.frame=0; _avDraw(); } });
}
function _avSet(key,value){
  _av3d.config[key]=value;
  _av3d.parts=buildAvatarParts(_av3d.config);
  _avRenderControls(); _avQueue();
}
function _avRenderControls(){
  const tabs=document.getElementById('av3d-tabs'), box=document.getElementById('av3d-options');
  tabs.innerHTML=''; box.innerHTML='';
  if(!_av3d.editing) return;
  Object.keys(AV_TABS).forEach(name=>{
    const t=document.createElement('button'); t.type='button'; t.className='av3d-tab'+(name===_av3d.tab?' on':'');
    t.textContent=name; t.setAttribute('aria-pressed',String(name===_av3d.tab));
    t.onclick=()=>{ _av3d.tab=name; _av3d.zoom=name==='Hair'; _avRenderControls(); _avQueue(); };
    tabs.appendChild(t);
  });
  AV_TABS[_av3d.tab].forEach(([kind,key,label])=>{
    const h=document.createElement('div'); h.className='friend-head'; h.textContent=label; box.appendChild(h);
    const row=document.createElement('div'); row.className='av3d-row'; box.appendChild(row);
    const chip=(cls,on,press)=>{
      const b=document.createElement('button'); b.type='button'; b.className=cls+(on?' on':'');
      b.setAttribute('aria-pressed',String(on)); b.dataset.key=key; b.onclick=press; row.appendChild(b); return b;
    };
    if(kind==='colour') AV_COLOUR_KEYS[key].forEach((hex,i)=>{
      const b=chip('av3d-swatch',_av3d.config[key]===i,()=>_avSet(key,i));
      b.style.background=hex; b.dataset.value=i; b.setAttribute('aria-label',label+' '+(i+1));
    });
    if(kind==='choice') Object.entries(AV_CHOICES[key]).forEach(([value,text])=>{
      const b=chip('av3d-chip',_av3d.config[key]===value,()=>_avSet(key,value)); b.textContent=text; b.dataset.value=value;
    });
    if(kind==='wear') Object.entries(AV_WEAR).forEach(([value,text])=>{
      const on=_av3d.config.wear.includes(value);
      const b=chip('av3d-chip',on,()=>_avSet('wear',on?_av3d.config.wear.filter(w=>w!==value):[..._av3d.config.wear,value]));
      b.textContent=text; b.dataset.value=value;
    });
  });
}
function _avDrag(canvas){
  let from=null;
  canvas.onpointerdown=e=>{ from=e.clientX; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove=e=>{ if(from===null||!_av3d) return; _av3d.yaw+=(e.clientX-from)*.012; from=e.clientX; _avQueue(); };
  canvas.onpointerup=canvas.onpointercancel=()=>{ from=null; };
  canvas.onkeydown=e=>{
    if(!_av3d||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')) return;
    e.preventDefault(); _av3d.yaw+=e.key==='ArrowLeft'?-.25:.25; _avQueue();
  };
}
function _avOpen(config, editing, title){
  const canvas=document.createElement('canvas');
  canvas.id='av3d-canvas'; canvas.width=640; canvas.height=720; canvas.tabIndex=0;
  canvas.setAttribute('aria-label','3D avatar. Drag or use the arrow keys to turn it.');
  const stage=document.getElementById('av3d-stage');
  stage.innerHTML=''; stage.appendChild(canvas);
  const renderer=createAvatarRenderer(canvas);
  if(!renderer){ showToast('Not supported',scbErr('SCB-AV3D-01','This browser can\'t show 3D avatars.')); return false; }
  _av3d={config:avatarConfig(config), renderer, yaw:-.3, zoom:false, tab:'Body', editing, frame:0};
  _av3d.parts=buildAvatarParts(_av3d.config);
  _avDrag(canvas);
  document.getElementById('av3d-title').textContent=title;
  document.getElementById('av3d-save').hidden=!editing;
  document.getElementById('av3d-modal').classList.toggle('viewing',!editing);
  _avRenderControls();
  openModal('av3d-modal');
  _avDraw();
  return true;
}
function openAvatarStudio(){
  if(!me) return;
  const u=lookupUser(me.number);
  closeModal('avatar-modal');
  _avOpen(me.avatar3d||(u&&u.avatar3d), true, 'Your 3D avatar');
}
function viewAvatar3d(number){
  const u=lookupUser(number);
  if(!u || !u.avatar3d) return;
  closeModal('user-profile-modal');
  _avOpen(u.avatar3d, false, (dec(u.name)||('#'+number)));
}
function closeAvatarStudio(){
  if(_av3d){ cancelAnimationFrame(_av3d.frame); _av3d.renderer.lose(); _av3d=null; }
  closeModal('av3d-modal');
}
async function saveAvatarStudio(){
  if(!_av3d||!me) return;
  const config=avatarConfig(_av3d.config), picture=avatarSnapshot(config);
  if(!picture) return;
  const btn=document.getElementById('av3d-save');
  btn.disabled=true;
  try{
    await fbdb.ref('users/'+me.number).update({avatar:picture, avatar3d:config});
    me.avatar=picture; me.avatar3d=config;
    const u=lookupUser(me.number); if(u){ u.avatar=picture; u.avatar3d=config; }
    saveStorage();
    try{ renderMyCard(); }catch(e){ console.warn('avatar card refresh failed',e); }
    const big=document.getElementById('settings-avatar'); if(big) renderAvatar(big,{name:dec(me.name),avatar:picture},56);
    closeAvatarStudio();
    showToast('Saved','Your 3D avatar is now your profile picture.');
  }catch(e){
    showToast('Couldn\'t save',scbErr('SCB-AV3D-02','Your avatar couldn\'t be saved. Check your connection and try again.',(e&&e.message)||'error'));
  }finally{ btn.disabled=false; }
}

(function initAvatarStudio(){
  const on=(id,fn)=>{ const el=document.getElementById(id); if(el) el.onclick=fn; };
  on('av3d-open-btn',openAvatarStudio);
  on('av3d-save',saveAvatarStudio);
  on('av3d-cancel',closeAvatarStudio);
  on('av3d-x',closeAvatarStudio);
  on('user-profile-3d-btn',()=>viewAvatar3d(_userProfileTarget));
  // The 3D button belongs to people who have made an avatar.
  const baseProfile=openUserProfile;
  openUserProfile=function(number){
    baseProfile(number);
    const btn=document.getElementById('user-profile-3d-btn'), u=lookupUser(number);
    if(btn) btn.style.display=u&&u.avatar3d?'block':'none';
  };
  // The custom picture editor offers it for your own profile only.
  const baseEditor=openAvatarEditor;
  openAvatarEditor=function(forSetup=false,forGroup=false){
    baseEditor(forSetup,forGroup);
    const btn=document.getElementById('av3d-open-btn');
    if(btn) btn.style.display=(forSetup||forGroup)?'none':'block';
  };
  // Escape and the backdrop close dialogs without going through the buttons.
  const modal=document.getElementById('av3d-modal');
  if(modal) new MutationObserver(()=>{
    if(!modal.classList.contains('visible') && _av3d){ _av3d.renderer.lose(); _av3d=null; }
  }).observe(modal,{attributes:true,attributeFilter:['class']});
})();
