// Failure injection: the database refuses saves, and the browser's storage is full.
const { chromium } = require('playwright'); const L = require('./lib');
(async () => {
  const b = await chromium.launch();
  let { p, errs } = await L.openApp(b);
  await L.openChat(p, 'dm_1111_2222');
  await p.evaluate(() => { __fake.denyWrite.push(/^\/(conversations|msgs|convo)/); window.__told = []; const t = window.showToast; window.showToast = (a, c) => { __told.push(a + ' ' + c); return t(a, c); }; });
  await p.fill('#msg-input', 'this cannot be saved'); await p.evaluate(() => Promise.resolve(sendMsg()).catch(e => __told.push('THROWN ' + e.message))); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({ told: __told, typed: document.getElementById('msg-input').value, screen: document.body.innerText }));
  L.ok(!r.told.some(t => t.startsWith('THROWN')), 'a refused save does not throw out of send', r.told.join(' | '));
  L.ok(r.told.length > 0 || /fail|couldn|not sent|retry/i.test(r.screen), 'a refused save is reported to the person');
  L.ok(r.typed === 'this cannot be saved' || /this cannot be saved/.test(await L.chatText(p)), 'the typed message is not silently lost');
  L.ok(!errs.length, 'no script errors with saves refused', errs[0]);
  ({ p, errs } = await L.openApp(b));
  await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await L.openChat(p, 'dm_1111_2222'); await p.fill('#msg-input', 'storage is full'); await p.evaluate(() => sendMsg()); await p.waitForTimeout(800);
  for (const [what, code] of [['changing the theme', "setTheme('light')"], ['drawing the chat list', 'renderSidebar()'], ['opening Settings', 'showSettings()']]) {
    const why = await p.evaluate(c => { try { eval(c); return ''; } catch (e) { return e.message; } }, code);
    L.ok(!why, what + ' works with storage full', why);
  }
  L.ok(/storage is full/.test(await p.evaluate(() => JSON.stringify(__fake.db))) || /storage is full/.test(await p.evaluate(() => document.body.innerText)), 'sending still works with storage full');
  L.ok(!errs.length, 'no script errors with storage full', errs[0]);
  await b.close(); L.done();
})().catch(L.crash);
