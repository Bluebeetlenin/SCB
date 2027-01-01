// Meeting video in the real browser engines (Chrome, Safari/WebKit, Firefox): the app's own renderMeetingGrid()
// gets a live remote stream (a moving canvas, no camera needed) and every tile must either play or offer the
// "Tap to play" button, and the button must start it. Run in the Cross-browser workflow; also: ENGINES=webkit,firefox.
// Not a *.test.js: full-check only has Chromium. Usage: node scripts/local-test/cross-video.js
const { chromium, firefox, webkit } = require('playwright'); const { openApp } = require('./app-helper');
const want = (process.env.ENGINES || 'chromium,webkit,firefox').split(','); let bad = 0, missing = 0;
const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
(async () => {
  for (const eng of [chromium, webkit, firefox].filter(e => want.includes(e.name()))) {
    const name = eng.name(); let b;
    try { b = await eng.launch(); } catch (e) { console.log('NOT VERIFIED ' + name + ': ' + e.message.split('\n')[0]); missing++; continue; }
    // WebKit on Windows can't make a video stream from a canvas, so there is nothing to show in the tiles.
    const probe = await b.newPage(), can = await probe.evaluate(() => 'captureStream' in HTMLCanvasElement.prototype); await probe.close();
    if (!can) { console.log('NOT VERIFIED ' + name + ': this build has no canvas.captureStream'); missing++; await b.close(); continue; }
    for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
      const label = name + ' ' + vp.width;
      try {
        const { p, errs } = await openApp(b, { viewport: vp });
        await p.evaluate(() => {
          const mk = (c) => { const cv = document.createElement('canvas'); cv.width = 320; cv.height = 240; const g = cv.getContext('2d'); let i = 0;
            setInterval(() => { g.fillStyle = c; g.fillRect(0, 0, 320, 240); g.fillStyle = '#fff'; g.fillRect((i++ * 7) % 300, 100, 20, 20); }, 40); return cv.captureStream(25); };
          meetingState = { myId: '1111_me', peers: { '2222_a': { label: 'Sam', stream: mk('#335') }, '3333_b': { label: 'Kim', stream: mk('#533') } }, localStream: mk('#353'), mode: 'livekit' };
          document.getElementById('scb-meeting-room').classList.add('visible'); renderMeetingGrid();
        });
        await p.waitForTimeout(2500);
        let st = await p.evaluate(() => [...document.querySelectorAll('#scb-meeting-grid .scb-meet-tile')].map(tile => { const v = tile.querySelector('video');
          return { has: !!v.srcObject, ready: v.readyState, time: v.currentTime, paused: v.paused, tap: !!tile.querySelector('.scb-meet-tap'), inline: v.hasAttribute('playsinline') }; }));
        t(label + ': three tiles drawn, each with a stream and playsinline', st.length === 3 && st.every(x => x.has && x.inline), JSON.stringify(st));
        const tapped = st.filter(x => x.tap).length;
        if (tapped) { await p.click('.scb-meet-tap'); await p.waitForTimeout(800); }
        st = await p.evaluate(() => [...document.querySelectorAll('#scb-meeting-grid .scb-meet-tile')].map(tile => { const v = tile.querySelector('video'); return { time: v.currentTime, paused: v.paused, tap: !!tile.querySelector('.scb-meet-tap') }; }));
        const stuck = st.filter(x => x.paused && !x.tap);
        t(label + ': every tile plays or offers a working tap-to-play (' + tapped + ' needed a tap)', st.length === 3 && stuck.length === 0 && st.every(x => x.time > 0 || x.tap), JSON.stringify(st));
        t(label + ': no script errors', errs.length === 0, errs.slice(0, 2).join(' | '));
      } catch (e) { t(label + ': ran', false, e.message.split('\n')[0]); }
    }
    await b.close();
  }
  console.log(bad ? bad + ' FAILED' : missing ? 'passed where it ran; ' + missing + ' engine(s) not verified' : 'all passed'); process.exit(bad ? 1 : missing ? 3 : 0);
})();
