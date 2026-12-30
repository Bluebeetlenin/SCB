// Desktop notifications without a real push service: the service worker's click handler (run in a sandbox with
// stub `clients`), and sendNotif() in the real app (shown only while the tab is hidden, tagged per chat).
const fs = require('fs'), vm = require('vm'), path = require('path'); const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
function runSw(clientsList, data) {
  const handlers = {}, log = { closed: false, opened: null, posted: [], focused: 0 };
  const win = clientsList ? { postMessage: m => log.posted.push(m), focus: () => { log.focused++; return Promise.resolve(); } } : null;
  const self = { addEventListener: (n, f) => { handlers[n] = f; }, skipWaiting() {} };
  const clients = { claim() {}, matchAll: () => Promise.resolve(win ? [win] : []), openWindow: u => { log.opened = u; return Promise.resolve(); } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'sw.js'), 'utf8'), { self, clients });
  let p; handlers.notificationclick({ notification: { close() { log.closed = true; }, data }, waitUntil: x => { p = x; } });
  return p.then(() => log);
}
(async () => {
  let l = await runSw(true, { convoKey: 'dm_1_2' });
  t('click closes the notice, tells the open window which chat, and focuses it', l.closed && l.posted.length === 1 && l.posted[0].type === 'open-chat' && l.posted[0].convoKey === 'dm_1_2' && l.focused === 1, JSON.stringify(l));
  l = await runSw(true, {});
  t('click with no chat only focuses the window', l.closed && l.posted.length === 0 && l.focused === 1, JSON.stringify(l));
  l = await runSw(false, { convoKey: 'x' });
  t('click with no window open opens the site', l.closed && l.opened === '/', JSON.stringify(l));
  l = await runSw(false, undefined);
  t('click with no data does not crash', l.closed && l.opened === '/', JSON.stringify(l));
  for (const open of [false, true]) {
    const handlers = {}, shown = [], notes = [];
    const self = { addEventListener: (n, f) => { handlers[n] = f; }, skipWaiting() {}, registration: {
      showNotification: (title, o) => { shown.push(o); notes.push({ closed: false, close() { this.closed = true; } }); return Promise.resolve(); },
      getNotifications: () => Promise.resolve(notes) } };
    const clients = { matchAll: () => Promise.resolve(open ? [{ visibilityState: 'visible' }] : []) };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'sw.js'), 'utf8'), { self, clients });
    let p; handlers.push({ waitUntil: x => { p = x; } }); await p;
    t('a push always shows a notice' + (open ? ', silently and at once removed while the app is open' : ''),
      shown.length === 1 && shown[0].silent === open && notes[0].closed === open, JSON.stringify({ shown, notes }));
  }

  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  await p.evaluate(() => {
    window.__n = []; window.Notification = class { constructor(title, o) { window.__n.push({ title, o }); } close() {} };
    Notification.permission = 'granted'; try { shouldSuppressNotifications = () => false; } catch (e) {}
    window.__opened = []; window.dashOpenChat = k => window.__opened.push(k);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden });
  });
  await p.evaluate(() => { window.__hidden = false; sendNotif('Bob', 'hi', 'dm_a'); });
  t('no desktop notice while the tab is visible', (await p.evaluate(() => window.__n.length)) === 0, '');
  await p.evaluate(() => { window.__hidden = true; sendNotif('Bob', 'hi', 'dm_a'); });
  const n = await p.evaluate(() => window.__n);
  t('a notice is shown while the tab is hidden, tagged for its chat', n.length === 1 && n[0].o.tag === 'scb-dm_a' && n[0].o.data.convoKey === 'dm_a' && n[0].o.renotify === true, JSON.stringify(n));
  await p.evaluate(() => { Notification.permission = 'denied'; sendNotif('Bob', 'hi', 'dm_b'); });
  t('no notice when permission is denied', (await p.evaluate(() => window.__n.length)) === 1, '');
  await p.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open-chat', convoKey: 'dm_z' } })));
  t('a message from the service worker opens that chat', (await p.evaluate(() => window.__opened)).join() === 'dm_z', '');
  t('no script errors', errs.length === 0, errs.join(' | '));
  await b.close(); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
