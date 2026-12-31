// Our own emoji drawings (emoji/<code>.svg) shown in place of the device's.
// The real character stays in the page, hidden, so copying, textContent and
// screen readers are unchanged. Anything not in this list is left alone.
const SCB_EMOJI_ART=new Set('1f432 2618 1fa94 1f3ee 1f602 1f600 1f60d 1f621 1f634 1f914 1f44d 1f44b 1f44f 1f64f 2764 1f525 1f389 26a0 2705 1f4de 1f512 2601 1f4ac 1f465 1f511 1f3c5 1f514 1f436 1f441 274c 1f507 1f3ae 1f4cc 1f5a5 23f0 1f43a 2b50 1f4cb 270f 1f6ab 1f50a 1f6a9 1f4ce 1f680 1f3c6 1f5d1 1f527 2600 1f399 2753 1f4c1 1f510 26d4 1f342 1f4f7 1f6e1 1f504 26a1 2328 1f195 1f4dd 1f4ca 1f480 1f50d 1f4c5 1f3a5 2709 1f534 1f5bc 2728 1f41b 1f451 1f4f9 1f3a8 1f550 1f33f 1f30d 1f4a1 1f319 1f3b2 1f341 2795 1f382 1f326 1f327 26c8 1f4f5 1f30c 2744 1f310 2611 1f343 1f91d 1f49c 23f3 1f3b5 1f338 1f98a 1f981 1f98b 1f4a5 26bd 1f642 1f604 1f92b 1f328 1f4e4 1f39e 1f305 1f9f5 1f9cd 1f4da 1f4c4 1f517 1f36a 1f4e2 2622 1f9ea 1f7e2 1f916 1f513 1f4e6 1f43c 1f427 1f431 1f43b 1f984 1f419 1f422 1f438 1f42f 1f383 1f31f 1f308 1f3b8 1f3af 1f3ac 1f3a4 1f3a7 1f340 1f355 1f366 1f32e 1f60e 1f48e 1f4a3 1f648 1f6d1 2b07 1f9ee 1f601 1f923 1f618 1f62d 1f973 1f44e 1f64c 1f4aa 1f9e1 1f49b 1f49a 1f499 1f5a4 1f90d 1f495 1f493 1f497 1f496 1f3c0 1f4af 1f501 1f324 1f32b 2b55 1f524 1f4f8 1f4e3 1f4e7 1f46a 1f1fa-1f1f8 1f1ea-1f1f8 1f1eb-1f1f7 1f1e9-1f1ea 1f1e7-1f1f7 1f1f8-1f1e6 1f1e8-1f1f3 1f1ef-1f1f5 1f1ee-1f1f3 1f1f7-1f1fa 1f6a6 1f3f7 1f331 1f333 1f3d4 1f5e3 1f528 1f3d7 1f3db 1f5fa 1f9ed 26fa 1fa7a 1f9fe 1f9f9 1f7e1 1f508 23f1 1f535 1f7e0 1f7e3 1f536 1f409 1f985 1f988 1f99c 1f47e 1f6f8 1f52d 1f4ab 1f3ad 1f33a 1f33b 1f334 1f977 1f9d9 1f9dc 1f9b8 1f921 1f47b 1f920 1f52e 2694 1f5e1 1f9f2 1f4bb 2139 1f62e 1f605 1f60a 1f607 1f609 1f61c 1f610 1f971 1f631 1f92f 1f974 1f929 1f60f 1f62c 1f644 1f624 1f917 270c 1f91e 1f44c 1f919 1fae1 1f595 270b 1f44a 1f91b 1f91c 1f485 1f90c 1f90e 1f494 2764-200d-1f525 1f49e 1f498 1f49d 1f428 1f42e 1f437 1f435 1f649 1f64a 1f414 1f986 1f989 1f434 1f41d 1f40d 1f991 1f433 1f34f 1f34e 1f354 1f35f 1f32d 1f37f 1f369 1f370 1f36b 1f36c 1f36d 2615 1f37a 1f377 1f942 1f37e 1f349 1f347 1f353 1f351 1f951 1f35c 1f363 1f357 1f953 1f3c8 26be 1f3be 1f3d0 1f3b1 1f3d3 1f579 1f3b3 1f947 1f4a4 1f381 1f4b0 26c4 2757 1f500 2b06 25b6 23f8 23f9 1f197 1f5e8 1f970 1f606 1f639 1f38a 1f388 1f387 1f386 1f300 1f30e 1f30f 1faa9 1f622 1f3b6 1f384 1f4e1 26c5 1f615 1f61f 1f628 1f630 26b0 1f6aa 1f937 1f515 1fa99 1f50e 1f4f2 1f6a8 1f4f4'.split(' '));
const _scbArtRe=/(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)/gu;
const _scbArtSkip='scb-e,textarea,input,select,option,script,style,title,svg,code,pre,[contenteditable]';
function scbEmojiCode(ch){ return Array.from(ch).map(c=>c.codePointAt(0)).filter(c=>c!==0xfe0f).map(c=>c.toString(16)).join('-'); }
function scbDrawEmojiNode(node){
  const parent=node.parentElement, text=node.nodeValue;
  if(!parent||!text||parent.closest(_scbArtSkip)) return;
  let frag=null, at=0;
  for(const m of text.matchAll(_scbArtRe)){
    const c=scbEmojiCode(m[0]);
    if(!SCB_EMOJI_ART.has(c)) continue;
    frag=frag||document.createDocumentFragment();
    if(m.index>at) frag.appendChild(document.createTextNode(text.slice(at,m.index)));
    const box=document.createElement('scb-e'), real=document.createElement('scb-t');
    box.style.backgroundImage='url("/emoji/'+c+'.svg")';
    real.textContent=m[0];
    box.appendChild(real); frag.appendChild(box);
    at=m.index+m[0].length;
  }
  if(!frag) return;
  if(at<text.length) frag.appendChild(document.createTextNode(text.slice(at)));
  // One wrapper, so a flex button keeps the space between the drawing and the words.
  const whole=document.createElement('scb-w'); whole.appendChild(frag);
  parent.replaceChild(whole,node);
}
function scbDrawEmoji(root){
  if(!root) return;
  if(root.nodeType===3){ scbDrawEmojiNode(root); return; }
  if(root.nodeType!==1) return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT), nodes=[];
  while(walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(scbDrawEmojiNode);
}
(function initEmojiArt(){
  let queue=[];
  const flush=()=>{ const q=queue; queue=[]; q.forEach(n=>{ if(n.isConnected) scbDrawEmoji(n); }); };
  new MutationObserver(list=>{
    const first=!queue.length;
    list.forEach(r=>{ if(r.type==='characterData') queue.push(r.target); else r.addedNodes.forEach(n=>queue.push(n)); });
    if(first&&queue.length) Promise.resolve().then(flush);
  }).observe(document.body,{childList:true,subtree:true,characterData:true});
  scbDrawEmoji(document.body);
})();
