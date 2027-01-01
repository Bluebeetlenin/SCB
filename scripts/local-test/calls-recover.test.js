// A refused calls listener must come back by itself, and only a lasting refusal may be shown.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  await p.evaluate(() => {
    window.__toasts = []; window.showToast = (...a) => window.__toasts.push(a.join(' ')); window.startCallRingtone = () => {};
    // Waiting times are recorded and shortened, for this listener only.
    window.__waits = []; const real = window.setTimeout;
    window.setTimeout = (f, ms, ...a) => { if (f === watchIncomingCalls) { window.__waits.push(ms); ms = window.__hold || 20; } return real(f, ms, ...a); };
  });
  const rings = async from => {
    await p.evaluate(f => fbdb.ref('calls/1111_' + f).set({ from: f, to: 1111, fromName: 'Bob', time: Date.now(), status: 'ringing' }), from); await p.waitForTimeout(300);
    const r = await p.evaluate(() => document.getElementById('incoming-call-modal').classList.contains('visible'));
    await p.evaluate(async f => { cleanupIncomingWatcher(); closeModal('incoming-call-modal'); await fbdb.ref('calls/1111_' + f).remove(); }, from); await p.waitForTimeout(200);
    return r;
  };
  const state = () => p.evaluate(() => ({ toasts: window.__toasts.filter(t => /SCB-CALL-08/.test(t)), waits: window.__waits, friends: _friendsState }));

  ok(await rings(2222), 'a call rings at first');
  await p.evaluate(() => __fake.dropListeners(/^\/(calls|friends|friend_requests)(\/|$)/)); await p.waitForTimeout(400);
  let s = await state();
  ok(await rings(2222), 'after one refusal calls still ring, with no reload');
  ok(s.toasts.length === 0, 'and nothing is shown');
  ok(s.friends === 'on', 'the friends list is back too');

  await p.evaluate(() => { window.__waits = []; __fake.denyListen.push(/^\/calls$/); __fake.dropListeners(/^\/calls$/); }); await p.waitForTimeout(700);
  s = await state();
  ok(s.toasts.length === 1, 'a lasting refusal is shown once: ' + s.toasts.length);
  ok(/Reload the page/.test(s.toasts[0] || '') && !/rules/i.test(s.toasts[0] || ''), 'and says what to do');
  ok(s.waits.slice(0, 5).join() === '2000,10000,30000,300000,300000', 'it asks less and less often: ' + s.waits.slice(0, 5));
  await p.evaluate(() => { __fake.denyListen.length = 0; }); await p.waitForTimeout(300);
  ok(await rings(2222), 'calls ring again once the database allows it');

  await p.evaluate(() => { window.__waits = []; window.__hold = 400; __fake.dropListeners(/^\/calls$/); stopWatchingIncomingCalls(); }); await p.waitForTimeout(700);
  ok(await p.evaluate(() => !_globalCallsHandler), 'stopping on purpose also stops the retry');
  await p.evaluate(() => { window.__hold = 0; window.__waits = []; window.__toasts = []; watchIncomingCalls(); window._scbEndingSession = true; __fake.dropListeners(/^\/calls$/); }); await p.waitForTimeout(300);
  s = await state();
  ok(s.toasts.length === 0 && s.waits.length === 0, 'signing out shows nothing and retries nothing');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  await b.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
