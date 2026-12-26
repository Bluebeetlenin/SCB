// Every suggestion button Cloudy shows must get a useful answer, not an error or "not sure".
// Run: node scripts/local-test/cloudy-chips.test.js
const { chromium } = require('playwright'); const fs = require('fs'); const h = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const src = ['js/chat/extras.js', 'js/privacy.js'].map(f => fs.readFileSync(__dirname + '/../../' + f, 'utf8')).join('\n');
  const chips = [...new Set([...src.matchAll(/(?:chips:|_cloudyDeliverMsg\([^\n]*?,)\s*\[([^\]]+)\]/g)].flatMap(m => [...m[1].matchAll(/'((?:[^'\\]|\\.)+)'/g)].map(x => x[1])))];
  ok(chips.length >= 8, 'found the suggestion buttons (' + chips.length + ')');
  const b = await chromium.launch(); const { p, errs } = await h.openApp(b);
  for (const chip of chips) {
    const reply = await p.evaluate(async t => {
      localStorage.removeItem('cc_cloudy_msgs');
      await _sendToCloudyChat(t.replace(/^\S+\s/, '')); await new Promise(r => setTimeout(r, 1700));
      return JSON.parse(localStorage.getItem('cc_cloudy_msgs') || '[]').filter(m => m.side !== 'out').map(m => m.text || '').join(' ');
    }, chip);
    ok(reply && !/SCB-ASST|Not sure what you meant|slash commands|Type 'help'/.test(reply), chip + ' → ' + reply.slice(0, 60).replace(/\n/g, ' '));
  }
  const said = await p.evaluate(async () => {
    const seen = []; const real = window.showToast; window.showToast = (a, b) => seen.push(String(b));
    activeConvo = { key: 'cloudy', _isCloudy: true, type: 'dm' };
    await cloudySetReminder('in 10 minutes', 'stretch'); window.showToast = real; return seen.join(' ');
  });
  ok(/SCB-ASST-26/.test(said), 'a reminder with nowhere to go says so instead of doing nothing');
  ok(errs.length === 0, 'no errors' + (errs[0] ? ': ' + errs[0] : ''));
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
