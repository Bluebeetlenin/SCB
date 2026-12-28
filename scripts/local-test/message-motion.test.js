// Redrawing a chat must not replay every bubble or reload its GIFs; only new messages animate.
// Run: node scripts/local-test/message-motion.test.js
const { chromium } = require('playwright'); const h = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const { p, errs } = await h.openApp(b, { viewport: { width: 1280, height: 800 } });
  await p.route('https://media.giphy.com/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"/>' }));
  await p.evaluate(() => openChat(contacts.find(x => x && x.key === 'dm_1111_2222'))); await p.waitForTimeout(800);
  const draw = extra => p.evaluate(async extra => {
    const c = convosCache.find(x => x && x.key === activeConvo.key), t = Date.now();
    for (const [id, from, gif] of extra) c.messages.push(Object.assign({ id, from, time: t, seen: [1111, 2222] }, gif ? { gif: 'https://media.giphy.com/media/x/giphy.gif' } : { text: 'hi ' + id }));
    lastMsgHash = ''; renderMessages(c.messages);
  }, extra);
  await draw([['n1', 2222], ['n2', 2222], ['n3', 1111, true]]); await p.waitForTimeout(900);
  await p.evaluate(() => { window.__gif = document.querySelector('[data-msg-id="n3"] img'); });
  await draw([['n4', 2222]]);
  const r = await p.evaluate(() => ({
    fresh: [...document.querySelectorAll('#messages-wrap .msg-new')].map(x => x.dataset.msgId),
    moving: [...document.querySelectorAll('#messages-wrap .msg-row')].filter(x => getComputedStyle(x).animationName !== 'none').length,
    sameGif: document.querySelector('[data-msg-id="n3"] img') === window.__gif,
    grouped: document.querySelector('[data-msg-id="n1"]').classList.contains('run-next') && document.querySelector('[data-msg-id="n2"]').classList.contains('run-prev')
  }));
  ok(r.fresh.join() === 'n4' && r.moving === 1, 'only the new message animates (' + r.fresh + ', ' + r.moving + ')');
  ok(r.sameGif, 'a loaded GIF is kept, not reloaded');
  ok(r.grouped, 'two quick messages from one person are grouped');
  ok(errs.length === 0, 'no page errors' + (errs[0] ? ': ' + errs[0] : ''));
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
