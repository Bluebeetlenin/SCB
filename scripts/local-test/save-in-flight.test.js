// A message sent while the previous save is still on its way must reach the server too.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  await p.evaluate(() => openChat(knownContacts().find(x => x.number === 2222))); await p.waitForTimeout(1500);
  // The server takes each write at once; only its acknowledgement is slow.
  await p.evaluate(() => { const ref = fbdb.ref.bind(fbdb); fbdb.ref = path => { const r = ref(path); const up = r.update; r.update = d => { const done = up(d); return new Promise(res => setTimeout(res, 1500)).then(() => done); }; return r; }; });
  const send = t => p.evaluate(t => { document.getElementById('msg-input').value = t; sendMsg(); }, t);
  const count = () => p.evaluate(() => Object.values(__fake.get('conversations/dm_1111_2222/messages') || {}).length);
  await send('first'); await p.waitForTimeout(700); await send('second'); await p.waitForTimeout(200); await send('third');
  await p.waitForTimeout(5000);
  ok(await count() === 5, 'all three messages reach the server');
  ok(await p.evaluate(() => _saveConvosPending === null && !_convosDirty), 'the save finishes');
  await p.evaluate(() => getConvos());
  ok(await p.evaluate(() => convoByKey('dm_1111_2222').messages.length) === 5, 'they are still there after a reload of the chat');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); process.exit(failed ? 1 : 0);
})();
