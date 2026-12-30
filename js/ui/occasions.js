// Holiday and national-day looks: a small prop on the logo, logo colours and an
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
  { id:'newyear',   name:'Happy New Year',        from:'12-30', to:'01-02', logo:['#6aa8e8','#c478b4'], prop:'burst' },
  { id:'christmas', name:'Merry Christmas',       from:'12-18', to:'12-26', logo:['#d42a2a','#1f7a45'], prop:'santa' },
  { id:'bahrain',   name:'Happy Bahrain National Day', from:'12-16', to:'12-17', logo:['#ce1126','#e8485a'], prop:'flagBH' },
  { id:'diwali',    name:'Happy Diwali',          moving:'diwali',  days:2, logo:['#f5a623','#c2410c'], prop:'lamp' },
  { id:'halloween', name:'Happy Halloween',       from:'10-25', to:'10-31', logo:['#f07b12','#5b2a86'], prop:'pumpkin' },
  { id:'thanks',    name:'Happy Thanksgiving',    thanksgiving:true,        logo:['#c2620e','#8a3b12'], prop:'leaf' },
  { id:'stpatrick', name:'Happy St Patrick\'s Day', from:'03-17', to:'03-17', logo:['#1fa35a','#0d6b36'], prop:'shamrock' },
  { id:'valentine', name:'Happy Valentine\'s Day', from:'02-14', to:'02-14', logo:['#e0407b','#a3124f'], prop:'heart' },
  { id:'safreedom', name:'Happy Freedom Day, South Africa', from:'04-27', to:'04-27', logo:['#007a4d','#002395'], prop:'flagZA' },
  { id:'usa',       name:'Happy Independence Day, USA', from:'07-04', to:'07-04', logo:['#b22234','#3c3b6e'], prop:'flagUS' },
  { id:'france',    name:'Happy Bastille Day',    from:'07-14', to:'07-14', logo:['#0055a4','#ef4135'], prop:'flagFR' },
  { id:'india',     name:'Happy Independence Day, India', from:'08-15', to:'08-15', logo:['#ff9933','#138808'], prop:'flagIN' },
  { id:'eidfitr',   name:'Eid Mubarak',           moving:'eidfitr', days:3, logo:['#12a37f','#0b6e4f'], prop:'moon' },
  { id:'eidadha',   name:'Eid Mubarak',           moving:'eidadha', days:3, logo:['#12a37f','#0b6e4f'], prop:'moon' },
  { id:'lunarny',   name:'Happy Lunar New Year',  moving:'lunarny', days:3, logo:['#d42a2a','#f5b301'], prop:'lantern' }
];

// Our own drawings, on a 24 x 24 box. Emoji flags do not show on Windows.
const SCB_OCC_PROPS = {
  santa:'<path d="M3 17C5 7 14 3 19 9l2 6-5-3-2 5z" fill="#d42a2a"/><rect x="2" y="15.500" width="14" height="4" rx="2" fill="#fff"/><circle cx="21" cy="16" r="2.600" fill="#fff"/>',
  pumpkin:'<ellipse cx="12" cy="14" rx="10" ry="8" fill="#f07b12"/><path d="M11 7c0-3 1-4 3-5l1 2c-1 1-2 2-2 3z" fill="#2f7d32"/><path d="M6 12l3-2 1 3zM18 12l-3-2-1 3zM6 16c3 4 9 4 12 0l-3 1-3-1-3 1z" fill="#3a1500"/>',
  leaf:'<path d="M12 2l3 6 6-2-3 7 4 2-8 3-1 4-2-4-8-2 4-3-3-7 6 2z" fill="#d9731a"/>',
  shamrock:'<circle cx="12" cy="7" r="5" fill="#1fa35a"/><circle cx="7" cy="13" r="5" fill="#1fa35a"/><circle cx="17" cy="13" r="5" fill="#1fa35a"/><path d="M11.500 13c0 4-1 7-3 9l2 1c2-3 2.500-6 2.500-10z" fill="#0d6b36"/>',
  burst:'<g fill="none" stroke="#e8a900" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.1 3.4"><path d="M12 9V1M15 12h8M12 15v8M9 12H1M14.1 9.9l5.7-5.7M14.1 14.1l5.7 5.7M9.9 14.1l-5.7 5.7M9.9 9.9L4.2 4.2"/></g>',
  heart:'<path d="M12 21S2 14.500 2 8.500A5 5 0 0 1 12 6a5 5 0 0 1 10 2.500C22 14.500 12 21 12 21z" fill="#e0407b"/>',
  lamp:'<path d="M2 13h20c-1 5-5 8-10 8S3 18 2 13z" fill="#c2410c"/><path d="M12 2c4 4 3 9 0 9s-4-5 0-9z" fill="#ffc233"/>',
  moon:'<path d="M15 2a10 10 0 1 0 7 15A8.500 8.500 0 0 1 15 2z" fill="#f5c542"/><path d="M18 5l1 2.500 2.500 1-2.500 1-1 2.500-1-2.500-2.500-1 2.500-1z" fill="#f5c542"/>',
  lantern:'<path d="M12 1v3" stroke="#f5b301" stroke-width="2"/><ellipse cx="12" cy="12" rx="9" ry="8" fill="#d42a2a"/><rect x="8" y="3" width="8" height="2.500" fill="#f5b301"/><rect x="8" y="18.500" width="8" height="2.500" fill="#f5b301"/>',
  flagUS:'<rect x="1" y="5" width="22" height="14" rx="1" fill="#fff"/><path d="M1 6.500h22M1 10.500h22M1 14.500h22M1 18h22" stroke="#b22234" stroke-width="2"/><rect x="1" y="5" width="10" height="7.500" fill="#3c3b6e"/>',
  flagIN:'<rect x="1" y="5" width="22" height="14" rx="1" fill="#fff"/><rect x="1" y="5" width="22" height="4.700" fill="#ff9933"/><rect x="1" y="14.300" width="22" height="4.700" fill="#138808"/><circle cx="12" cy="12" r="1.900" fill="none" stroke="#000080" stroke-width=".9"/>',
  flagFR:'<rect x="1" y="5" width="22" height="14" rx="1" fill="#fff"/><rect x="1" y="5" width="7.300" height="14" fill="#0055a4"/><rect x="15.700" y="5" width="7.300" height="14" fill="#ef4135"/>',
  flagZA:'<rect x="1" y="5" width="22" height="7" fill="#de3831"/><rect x="1" y="12" width="22" height="7" fill="#002395"/><path d="M1 5l10 7L1 19M11 12h12" fill="none" stroke="#fff" stroke-width="5"/><path d="M1 5l10 7L1 19M11 12h12" fill="none" stroke="#007a4d" stroke-width="3"/><path d="M1 8.500L6.500 12 1 15.500z" fill="#000" stroke="#ffb612" stroke-width="1"/>',
  flagBH:'<rect x="1" y="5" width="22" height="14" rx="1" fill="#ce1126"/><path d="M1 5h6l4 1.400-4 1.400 4 1.400-4 1.400 4 1.400-4 1.400 4 1.400-4 1.400 4 1.400-4 1.400H1z" fill="#fff"/>'
};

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
  document.querySelectorAll('.occ-prop').forEach(n=>n.remove());
  const stops=document.querySelectorAll('#scb-logo-grad stop');
  ['#6aa8e8','#6b62e0','#c478b4'].forEach((c,i)=>{ if(stops[i]) stops[i].setAttribute('stop-color',c); });
}
function _occProp(o){
  const span=document.createElement('span');
  span.className='occ-prop'; span.title=o.name; span.setAttribute('aria-hidden','true');
  span.innerHTML='<svg viewBox="0 0 24 24">'+SCB_OCC_PROPS[o.prop]+'</svg>';
  return span;
}
function scbApplyOccasion(date){
  _occClear();
  const o=scbOccasionsOn() ? scbOccasionFor(date||new Date()) : null;
  if(!o) return null;
  document.documentElement.classList.add('occ','occ-'+o.id);
  const stops=document.querySelectorAll('#scb-logo-grad stop');
  [o.logo[0],o.logo[0],o.logo[1]].forEach((c,i)=>{ if(stops[i]) stops[i].setAttribute('stop-color',c); });
  const bar=document.querySelector('#sb-titlebar > svg');
  if(bar){ const wrap=_occProp(o); wrap.classList.add('occ-on-bar'); bar.insertAdjacentElement('afterend',wrap); }
  const splash=document.getElementById('scb-splash-logo');
  if(splash) splash.appendChild(_occProp(o));
  document.querySelectorAll('.lp-brand').forEach(b=>b.appendChild(_occProp(o)));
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
