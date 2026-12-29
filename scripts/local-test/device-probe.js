// Real-device probe: serves the repo plus a probe page, a real browser (iOS Simulator Safari or Android Chrome)
// opens the probe, the probe loads the app in an iframe and reports back what that browser saw.
//   node scripts/local-test/device-probe.js serve <port> <resultFile>     (starts the server, exits when a report arrives or after 240 s)
// Report: user agent, landing page visible, sideways scroll, script errors, camera result. Exit 1 if the app did not load or errors occurred.
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..'); const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };
const PROBE = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font:16px sans-serif">probe running<iframe id=f src="/SoCloudyBro.html" style="width:100%;height:600px;border:0"></iframe><script>
const rep={ua:navigator.userAgent,touch:navigator.maxTouchPoints,w:innerWidth,errors:[]};const f=document.getElementById('f');
f.contentWindow.addEventListener('error',e=>rep.errors.push(String(e.message).slice(0,120)));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));(async()=>{const t0=Date.now();for(;;){await sleep(1000);try{const d=f.contentDocument,w=f.contentWindow,lp=d.getElementById('landing-page');
if(lp&&w.getComputedStyle(lp).display!=='none'&&/sign in|log in|get started/i.test(d.body.innerText)){rep.landing=true;rep.text=true;break}}catch(e){rep.err=String(e)}
if(Date.now()-t0>60000)break}rep.loadSeconds=Math.round((Date.now()-t0)/1000);try{const d=f.contentDocument,w=f.contentWindow;rep.sideways=d.documentElement.scrollWidth>w.innerWidth+1;rep.splash=!!d.getElementById('scb-splash')&&w.getComputedStyle(d.getElementById('scb-splash')).display!=='none';
rep.indexedDB=!!w.indexedDB;rep.crypto=!!(w.crypto&&w.crypto.subtle);rep.notif=typeof w.Notification;}catch(e){rep.err=String(e)}
try{const s=await navigator.mediaDevices.getUserMedia({video:true,audio:false});const v=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=s;document.body.appendChild(v);await v.play();await new Promise(r=>setTimeout(r,1500));rep.camera={ok:true,w:v.videoWidth,h:v.videoHeight,t:v.currentTime};s.getTracks().forEach(t=>t.stop())}catch(e){rep.camera={ok:false,name:e.name}}
fetch('/report',{method:'POST',body:JSON.stringify(rep)}).then(()=>{document.body.append(' reported')})})();</script>`;
if (process.argv[2] === 'serve') {
  const port = Number(process.argv[3] || 8899), out = process.argv[4] || 'probe-result.json';
  const srv = http.createServer((q, r) => {
    if (q.method === 'POST' && q.url === '/report') { let b = ''; q.on('data', d => b += d); q.on('end', () => { fs.writeFileSync(out, b); r.end('ok'); setTimeout(() => { srv.close(); process.exit(0); }, 300); }); return; }
    if (q.url === '/probe') { r.setHeader('content-type', 'text/html'); return r.end(PROBE); }
    const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, u === '/' ? 'SoCloudyBro.html' : u);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); return r.end(fs.readFileSync(f)); } r.statusCode = 404; r.end('nf'); });
  srv.listen(port, '0.0.0.0', () => console.log('probe server on ' + port)); setTimeout(() => { console.log('no report'); process.exit(3); }, 240000);
} else if (process.argv[2] === 'judge') {
  const r = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
  console.log('INFO browser: ' + r.ua + ' · app showed in ' + r.loadSeconds + 's'); t('app loaded: landing page visible with Sign in', r.landing && r.text, JSON.stringify(r)); t('no sideways scroll', r.sideways === false, ''); t('no script errors', r.errors.length === 0, r.errors.join(' | '));
  t('secure storage and crypto available', r.indexedDB && r.crypto, ''); console.log('INFO camera: ' + JSON.stringify(r.camera)); if (process.argv.includes('--need-camera')) t('camera stream plays', r.camera && r.camera.ok && r.camera.t > 0, JSON.stringify(r.camera));
  process.exit(bad ? 1 : 0);
}
