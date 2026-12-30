// Closed-app alerts in the app: the switch signs the device up, a sent message asks for
// an alert once, muting is passed on. Run: node scripts/local-test/push.test.js
const { chromium } = require('playwright');
const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const calls = [];
  const { p, errs } = await openApp(b, { init: async page => {
    await page.addInitScript(() => {
      let sub = null;
      const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', unsubscribe: async () => { sub = null; return true; } }) }, showNotification: async () => {}, getNotifications: async () => [] };
      Object.defineProperty(navigator, 'serviceWorker', { value: { register: async () => reg, ready: Promise.resolve(reg), getRegistration: async () => reg, addEventListener() {}, controller: null } });
      window.PushManager = window.PushManager || function () {};
      window.Notification = Object.assign(function () {}, { permission: 'granted', requestPermission: async () => 'granted' });
    });
  } });
  // After openApp, so it wins over the offline server's catch-all.
  await p.route('**/push/**', route => {
    const url = route.request().url(), body = route.request().postDataJSON && route.request().postData() ? route.request().postDataJSON() : null;
    calls.push({ route: url.split('/push/')[1], body });
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(url.endsWith('/key') ? { key: Buffer.alloc(65, 4).toString('base64url') } : { ok: true }) });
  });
  await p.evaluate(() => { firebase.auth().currentUser.getIdToken = async () => 'token'; });
  await p.evaluate(async () => { const box = document.getElementById('push-toggle'); box.checked = true; await pushToggle(box); });
  const signed = calls.find(c => c.route === 'subscribe');
  ok(!!signed && signed.body.endpoint.endsWith('/x') && await p.evaluate(() => document.getElementById('push-toggle').checked), 'the switch signs this device up');
  await p.evaluate(() => setNotifLevel('grp_one', 'muted')); await p.waitForTimeout(300);
  ok(calls.at(-1).route === 'subscribe' && calls.at(-1).body.muted.includes('grp_one'), 'muting a chat is passed on');
  await p.evaluate(async () => { await getConvos(); const c = convosCache.find(x => x.key === 'dm_1111_2222'); c.messages.push({ id: 'new1', from: me.number, time: Date.now(), text: 'hi' }); await saveConvos(); await saveConvos(); });
  await p.waitForTimeout(300);
  const told = calls.filter(c => c.route === 'notify');
  ok(told.length === 1 && told[0].body.chat === 'dm_1111_2222' && !told[0].body.text, 'a sent message asks for one alert, with no text: ' + told.length);
  await p.evaluate(async () => { await (await pushBrowserSub()).unsubscribe(); await pushSync(); });
  ok(await p.evaluate(async () => !!(await pushBrowserSub())) && calls.at(-1).route === 'subscribe', 'a subscription the browser dropped is made again');
  await p.evaluate(() => pushClearAll());
  ok(calls.some(c => c.body && c.body.all && c.body.off), 'account deletion clears every device');
  await p.evaluate(async () => { const box = document.getElementById('push-toggle'); box.checked = true; await pushToggle(box); });
  await p.evaluate(async () => { const box = document.getElementById('push-toggle'); box.checked = false; await pushToggle(box); });
  ok(calls.at(-1).body.off === true && await p.evaluate(async () => !(await pushBrowserSub()) && !localStorage.getItem('scb_push')), 'switching off removes the device');
  ok(!errs.length, 'no page errors' + (errs[0] ? ': ' + errs[0] : ''));
  await b.close();
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
