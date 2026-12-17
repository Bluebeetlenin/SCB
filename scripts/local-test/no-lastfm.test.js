// Last.fm was removed: no settings row, no network calls to it, Spotify row still works, no script errors.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper'); const fs = require('fs'), path = require('path');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(); const { p, ctx, errs } = await openApp(b); const hits = [];
  p.on('request', r => { if (/audioscrobbler|last\.fm/i.test(r.url())) hits.push(r.url()); });
  await p.evaluate(() => { try { localStorage.setItem('scb_lastfm_username', 'old'); renderMusicSettings(); } catch (e) {} }); await p.waitForTimeout(500);
  t('no Last.fm row in settings', await p.evaluate(() => !document.getElementById('scb-lastfm-row') && !/last\.fm/i.test(document.getElementById('settings-modal') ? document.getElementById('settings-modal').innerText : '')), '');
  t('Spotify row still there', await p.evaluate(() => !!document.getElementById('scb-spotify-row')), '');
  t('an old saved username is cleared', await p.evaluate(() => localStorage.getItem('scb_lastfm_username') === null), '');
  t('no requests to Last.fm', hits.length === 0, hits[0]);
  const root = path.join(__dirname, '..', '..'); const left = ['SoCloudyBro.html', 'vercel.json', 'js/ui/enhancements.js', 'js/core/diagnostics.js', 'js/auth/login.js'].filter(f => /last\.fm|lastfm|audioscrobbler/i.test(fs.readFileSync(path.join(root, f), 'utf8')));
  t('no Last.fm left in page, CSP or settings code', left.length === 0, left.join());
  t('no script errors', errs.length === 0, errs[0]);
  await ctx.close(); await b.close(); console.log(bad + ' FAIL'); process.exit(bad ? 1 : 0);
})();
