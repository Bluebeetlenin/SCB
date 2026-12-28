// Animated emoji. A known set moves (CSS only); everything else is left alone.
// Off with "reduce motion", or with the switch in Settings.
const SCB_EMOJI_MOVES = {
  beat:  '❤ 🧡 💛 💚 💙 💜 🖤 🤍 💖 💗 💓 💕 😍 🥰 😘',
  shake: '😂 🤣 😆 😹 💀',
  bounce:'🎉 🥳 🎊 🎈 🏆 ⭐ 🌟 🚀 😄 😁 🙌',
  wave:  '👋 👏 👍 👎 🤝 ✌ 🙏 💪',
  flick: '🔥 ✨ ⚡ 💥 🎇 🎆',
  spin:  '🌀 ⚽ 🏀 🌍 🌎 🌏 🪩',
  sway:  '😭 😢 😴 🎵 🎶 🌸 🍀 🎄 🎃'
};
const _scbEmojiMap = {};
Object.entries(SCB_EMOJI_MOVES).forEach(([move,list])=>list.split(' ').forEach(e=>{ _scbEmojiMap[e]=move; }));
// Longest first, each with its optional "show as emoji" mark.
const _scbEmojiRe = new RegExp('('+Object.keys(_scbEmojiMap).sort((a,b)=>b.length-a.length).join('|')+')\\uFE0F?','gu');

function scbEmojiMotionOn(){ try{ return localStorage.getItem('scb_emoji_still')!=='1'; }catch(e){ return true; } }
function scbEmojiSpan(text, move){
  const s=document.createElement('span');
  s.className='fx-emoji fx-'+move;
  s.textContent=text;
  return s;
}
// Wraps the known emoji inside an element's text. Works on text nodes only, so
// nothing a person typed is ever treated as markup.
function scbAnimateEmoji(root){
  if(!root || !scbEmojiMotionOn()) return;
  const walker=document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode:n=>n.parentElement && !n.parentElement.closest('scb-e,.fx-emoji,.quick-react-row,code,pre,textarea,a') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
  });
  const nodes=[]; while(walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node=>{
    const text=node.nodeValue;
    _scbEmojiRe.lastIndex=0;
    if(!_scbEmojiRe.test(text)) return;
    _scbEmojiRe.lastIndex=0;
    const frag=document.createDocumentFragment();
    let at=0, m;
    while((m=_scbEmojiRe.exec(text))){
      if(m.index>at) frag.appendChild(document.createTextNode(text.slice(at,m.index)));
      frag.appendChild(scbEmojiSpan(m[0], _scbEmojiMap[m[1]]));
      at=m.index+m[0].length;
    }
    if(at<text.length) frag.appendChild(document.createTextNode(text.slice(at)));
    node.parentNode.replaceChild(frag,node);
  });
  // Emoji already shown as our own drawing move as they are.
  root.querySelectorAll('scb-e').forEach(box=>{
    if(box.closest('.fx-emoji,.quick-react-row,code,pre,textarea,a')) return;
    const move=_scbEmojiMap[box.textContent.replace(/\uFE0F/g,'')];
    if(move) box.classList.add('fx-emoji','fx-'+move);
  });
}
function scbStillEmoji(el){
  // Anything holding a drawing keeps it; a plain wrapper goes back to text.
  if(el.localName==='scb-e'||el.querySelector('scb-e')) el.classList.remove('fx-emoji',...Object.keys(SCB_EMOJI_MOVES).map(m=>'fx-'+m));
  else el.replaceWith(document.createTextNode(el.textContent));
}
function scbAnimateMessages(){
  document.querySelectorAll('#messages-wrap .bubble,#messages-wrap .reaction-chip,#thread-messages-wrap').forEach(scbAnimateEmoji);
}
function toggleEmojiMotion(on){
  try{ if(on) localStorage.removeItem('scb_emoji_still'); else localStorage.setItem('scb_emoji_still','1'); }catch(e){}
  if(typeof lastMsgHash!=='undefined') lastMsgHash='';
  if(on) scbAnimateMessages();
  else document.querySelectorAll('.fx-emoji').forEach(scbStillEmoji);
}

(function initFunEmoji(){
  const box=document.getElementById('scb-emoji-toggle');
  if(box){ box.checked=scbEmojiMotionOn(); box.onchange=()=>toggleEmojiMotion(box.checked); }
  // Messages are redrawn in several places, so watch the lists themselves.
  const watch=el=>{
    if(!el) return;
    let queued=false;
    new MutationObserver(()=>{
      if(queued) return;
      queued=true;
      Promise.resolve().then(()=>{ queued=false; scbAnimateMessages(); });
    }).observe(el,{childList:true,subtree:true});
  };
  watch(document.getElementById('messages-wrap'));
  watch(document.getElementById('thread-messages-wrap'));
})();
