// Online Status off really hides you, line breaks survive, and Enter on a phone makes a new line.
const { chromium } = require('playwright'); const h = require('./app-helper');
let fails = 0; const ok = (c, name, extra) => { if (!c) { fails++; console.log('FAIL ' + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); } else console.log('PASS ' + name); };
const chat = () => ({ 'conversations/dm_1111_2222': { key: 'dm_1111_2222', type: 'dm', participants: [1111, 2222], memberSet: { 1111: true, 2222: true }, messages: { m1: { sender: 2222, from: 2222, text: 'one\ntwo\nthree', time: Date.now() - 60000, id: 'm1' } } } });
(async () => {
  const b = await chromium.launch();
  for (const [name, opts, phone] of [['phone', { viewport: { width: 390, height: 844 }, touch: true }, true], ['tablet', { viewport: { width: 820, height: 1180 }, touch: true }, true], ['desktop', {}, false]]) {
    const { p, ctx, errs } = await h.openApp(b, { ...opts, seed: chat() });
    await p.evaluate(() => dashOpenChat('dm_1111_2222')); await p.waitForTimeout(1200);
    const lines = await p.evaluate(() => { const el = [...document.querySelectorAll('.bubble')].find(e => e.textContent.includes('one')); return el ? el.querySelectorAll('br').length : -1; });
    ok(lines === 2, name + ': a three-line message keeps its line breaks', lines);
    const typed = await p.evaluate(() => { const i = document.getElementById('msg-input'); i.value = 'hello'; const e = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }); msgKeydown(e); return e.defaultPrevented; });
    ok(typed === !phone, name + (phone ? ': Enter is left to start a new line' : ': Enter sends'), typed);
    if (!phone) {
      const seen = await p.evaluate(async () => { const old = Date.now() - 600000; const beat = async on => { savePrivacyPref('showOnline', on); await fbdb.ref('users/1111/lastSeen').set(old); await heartbeat(); return (await fbdb.ref('users/1111/lastSeen').get()).val(); }; return { off: (await beat(false)) === old, on: (await beat(true)) > old }; });
      ok(seen.off, 'Online Status off: the heartbeat does not mark you as seen', seen);
      ok(seen.on, 'Online Status on: the heartbeat does', seen);
    }
    if (!phone) {
      const hid = await p.evaluate(async () => { savePrivacyPref('showOnline', true); await fbdb.ref('users/1111/prefs/privacy').set({ showOnline: false }); await loadPrefsFromFirebase(); return getPrivacyPref('showOnline', true); });
      ok(hid === false, 'Online Status turned off on another device is off here too', hid);
    }
    ok(!errs.length, name + ': no page errors', errs);
    await ctx.close();
  }
  await b.close(); process.exit(fails ? 1 : 0);
})();
