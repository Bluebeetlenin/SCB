// Holiday and national-day looks: art built into the logo, logo colours and an
// accent colour. Dates are the visitor's own. A colour theme the person picked
// themselves still wins, because it is set inline on <html>.

// Lunar and lunisolar dates cannot be worked out from the calendar, so they are
// listed. Eid depends on the moon sighting and can differ by a day.
const SCB_MOVING_DATES = {
  diwali:   { 2026:'11-08', 2027:'10-29', 2028:'10-17', 2029:'11-05', 2030:'10-26' },
  eidfitr:  { 2026:'03-20', 2027:'03-10', 2028:'02-27', 2029:'02-15', 2030:'02-05' },
  eidadha:  { 2026:'05-27', 2027:'05-17', 2028:'05-05', 2029:'04-24', 2030:'04-14' },
  lunarny:  { 2026:'02-17', 2027:'02-06', 2028:'01-26', 2029:'02-13', 2030:'02-03' }
};

// First match wins, so a single moving day comes before a week-long range it may
// fall in. from/to are MM-DD and may wrap over New Year.
const SCB_OCCASIONS = [
  { id:'newyear',   name:'Happy New Year',        from:'12-30', to:'01-02', logo:['#6aa8e8','#c478b4'], art:'newyear' },
  { id:'christmas', name:'Merry Christmas',       from:'12-18', to:'12-26', logo:['#ff3b4a','#c20a22'], art:'christmas' },
  { id:'bahrain',   name:'Happy Bahrain National Day', from:'12-16', to:'12-17', logo:['#ce1126','#e8485a'], fill:'bahrain' },
  { id:'diwali',    name:'Happy Diwali',          moving:'diwali',  days:2, logo:['#e0309e','#8a1590'], art:'diwali' },
  { id:'halloween', name:'Happy Halloween',       from:'10-25', to:'10-31', logo:['#9d4dff','#5b16c4'], art:'halloween' },
  { id:'thanks',    name:'Happy Thanksgiving',    thanksgiving:true,        logo:['#ffb52b','#ee7a00'], art:'thanks' },
  { id:'stpatrick', name:'Happy St Patrick\'s Day', from:'03-17', to:'03-17', logo:['#0f9f52','#046132'], art:'stpatrick' },
  { id:'valentine', name:'Happy Valentine\'s Day', from:'02-14', to:'02-14', logo:['#ff77ae','#f5136f'], art:'valentine' },
  { id:'safreedom', name:'Happy Freedom Day, South Africa', from:'04-27', to:'04-27', logo:['#007a4d','#002395'], fill:'safreedom' },
  { id:'usa',       name:'Happy Independence Day, USA', from:'07-04', to:'07-04', logo:['#b22234','#3c3b6e'], fill:'usa' },
  { id:'france',    name:'Happy Bastille Day',    from:'07-14', to:'07-14', logo:['#0055a4','#ef4135'], fill:'france' },
  { id:'india',     name:'Happy Independence Day, India', from:'08-15', to:'08-15', logo:['#ff9933','#138808'], fill:'india' },
  { id:'eidfitr',   name:'Eid Mubarak',           moving:'eidfitr', days:3, logo:['#12dca6','#007f5f'], art:'eid' },
  { id:'eidadha',   name:'Eid Mubarak',           moving:'eidadha', days:3, logo:['#12dca6','#007f5f'], art:'eid' },
  { id:'lunarny',   name:'Happy Lunar New Year',  moving:'lunarny', days:3, logo:['#ffcf1f','#f59300'], art:'lunarny' }
];

// Holiday art: the same Twemoji drawings the app already uses, one per day, all in
// the same corner of the S (the logo's own coordinates: x 208-496, y 235-507).
const _occR=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>';
const _occDot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
const _occEmoji=(code,x=448,y=222,size=136,turn=14)=>'<g transform="translate('+x+' '+y+') rotate('+turn+')"><image href="/emoji/'+code+'.svg" x="'+(-size/2)+'" y="'+(-size/2)+'" width="'+size+'" height="'+size+'"/></g>';
const SCB_OCC_ART = {
  newyear:_occEmoji('1f389'), christmas:_occEmoji('1f384',446,212,146,12), halloween:_occEmoji('1f383'), thanks:_occEmoji('1f341',452,226,132,24), stpatrick:_occEmoji('2618'), valentine:_occEmoji('2764'), diwali:_occEmoji('1fa94',430,206,140,0), eid:_occEmoji('1f319',472,206,124,0), lunarny:_occEmoji('1f3ee',456,226,140,14)
};

// National days: the flag's colours on the strokes of the S.
const SCB_OCC_FILLS = {
  usa:_occR(208,235,290,96,'#2f3f82')+_occR(208,331,290,80,'#e9ebf1')+_occR(208,411,290,97,'#c8263c')
    +'<path d="M238 262l7 18 19 1-15 12 5 19-16-11-16 11 5-19-15-12 19-1z" fill="#fff"/>',
  france:_occR(208,235,96,273,'#1f56c0')+_occR(304,235,96,273,'#e9ebf1')+_occR(400,235,98,273,'#e8394a'),
  india:_occR(208,235,290,96,'#ff9933')+_occR(208,331,290,80,'#e9ebf1')+_occR(208,411,290,97,'#138808')
    +'<circle cx="352" cy="371" r="24" fill="none" stroke="#000080" stroke-width="7"/>'+_occDot(352,371,7,'#000080'),
  safreedom:_occR(208,235,290,96,'#de3831')+_occR(208,331,290,80,'#007a4d')+_occR(208,411,290,97,'#002395')
    +'<path d="M208 312L282 371L208 430z" fill="#111" stroke="#ffb612" stroke-width="14"/>',
  bahrain:_occR(208,235,290,273,'#ce1126')+'<path d="M208 235H300L345 269L300 303L345 338L300 372L345 406L300 440L345 474L300 508H208Z" fill="#e9ebf1"/>'
};

const SCB_LOGO_COLOURS = ['#6aa8e8','#6b62e0','#c478b4'];
const _occMix=(a,b)=>'#'+[1,3,5].map(i=>Math.round((parseInt(a.substr(i,2),16)+parseInt(b.substr(i,2),16))/2).toString(16).padStart(2,'0')).join('');
// Everyday colours run corner to corner; a holiday is one flat colour.
function _occColour(svg, colours, upright){
  const grad=svg.querySelector('linearGradient');
  grad.setAttribute('x2', upright ? '208' : '496');
  grad.querySelectorAll('stop').forEach((s,i)=>s.setAttribute('stop-color',colours[i]));
  const shine=svg.querySelectorAll(':scope > path')[1];
  if(shine){ if(upright) shine.setAttribute('opacity','.18'); else shine.removeAttribute('opacity'); }
}
function _occGroup(cls, inner){
  const g=document.createElementNS('http://www.w3.org/2000/svg','g');
  g.setAttribute('class',cls); g.innerHTML=inner;
  return g;
}
// A flag is clipped to the S and sits under the shine.
function _occDress(svg, o, n){
  const [mark,shine]=svg.querySelectorAll(':scope > path');
  if(!shine) return;
  if(o.fill){
    const id='occ-clip-'+n;
    svg.insertBefore(_occGroup('occ-flag','<clipPath id="'+id+'"><path clip-rule="evenodd" d="'+mark.getAttribute('d')+'"/></clipPath><g clip-path="url(#'+id+')">'+SCB_OCC_FILLS[o.fill]+'</g>'), shine);
  }
  if(o.art){
    svg.setAttribute('overflow','visible');
    const art=_occGroup('occ-art','<title></title>'+SCB_OCC_ART[o.art]);
    art.querySelector('title').textContent=o.name;
    svg.appendChild(art);
  }
}

function _occMd(d){ return String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function _occInRange(md, from, to){ return from<=to ? (md>=from && md<=to) : (md>=from || md<=to); }
function _occThanksgiving(d){
  // US Thanksgiving is the fourth Thursday of November; dress up that Monday to Sunday.
  if(d.getMonth()!==10) return false;
  const first=new Date(d.getFullYear(),10,1).getDay();
  const thu=1+((4-first+7)%7)+21;
  return d.getDate()>=thu-3 && d.getDate()<=thu+3;
}
function scbOccasionFor(date){
  const md=_occMd(date);
  return SCB_OCCASIONS.find(o=>{
    if(o.thanksgiving) return _occThanksgiving(date);
    if(o.moving){
      const start=SCB_MOVING_DATES[o.moving][date.getFullYear()];
      if(!start) return false;
      const from=new Date(date.getFullYear(), +start.slice(0,2)-1, +start.slice(3));
      const day=new Date(date.getFullYear(), date.getMonth(), date.getDate());
      const gap=Math.round((day-from)/86400000);
      return gap>=0 && gap<o.days;
    }
    return _occInRange(md,o.from,o.to);
  }) || null;
}
function scbOccasionsOn(){ try{ return localStorage.getItem('scb_occasions_off')!=='1'; }catch(e){ return true; } }

function _occClear(){
  const root=document.documentElement;
  [...root.classList].filter(c=>c==='occ'||c.indexOf('occ-')===0).forEach(c=>root.classList.remove(c));
  document.querySelectorAll('.occ-flag,.occ-art').forEach(n=>n.remove());
  document.querySelectorAll('svg.scb-mark').forEach(m=>{ _occColour(m,SCB_LOGO_COLOURS,false); m.removeAttribute('overflow'); });
}
function scbApplyOccasion(date){
  _occClear();
  const o=scbOccasionsOn() ? scbOccasionFor(date||new Date()) : null;
  if(!o) return null;
  document.documentElement.classList.add('occ','occ-'+o.id);
  const colours=[o.logo[0], _occMix(o.logo[0],o.logo[1]), o.logo[1]];
  document.querySelectorAll('svg.scb-mark').forEach((m,i)=>{
    // New Year keeps the everyday colours; the firework is its holiday.
    if(o.id!=='newyear') _occColour(m,colours,true);
    _occDress(m,o,i);
  });
  return o;
}
function toggleOccasions(on){
  try{ if(on) localStorage.removeItem('scb_occasions_off'); else localStorage.setItem('scb_occasions_off','1'); }catch(e){}
  scbApplyOccasion();
}

(function initOccasions(){
  const box=document.getElementById('scb-occasions-toggle');
  if(box){ box.checked=scbOccasionsOn(); box.onchange=()=>toggleOccasions(box.checked); }
  scbApplyOccasion();
  // A tab left open past midnight picks up the new day when it is looked at again.
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) scbApplyOccasion(); });
})();
