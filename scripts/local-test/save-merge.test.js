// Two people writing to one chat at about the same moment: neither loses anything.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const KEY = 'conversations/dm_1111_2222';
  await p.evaluate(() => openChat(knownContacts().find(x => x.number === 2222))); await p.waitForTimeout(1500);
  // Stop listening, so this device's copy is out of date, as it is for a moment on a real network.
  await p.evaluate(() => stopConvoRealtime());
  await p.evaluate(async KEY => {
    const now = (await fbdb.ref(KEY).get()).val(); const msgs = Object.values(now.messages);
    msgs[0].reactions = { '👍': [2222] };
    msgs.push({ id: 'theirs', sender: 2222, from: 2222, text: 'from Bob', time: Date.now() });
    await fbdb.ref(KEY + '/messages').set(msgs);
    const c = convoByKey('dm_1111_2222');
    c.messages[0].reactions = { '❤️': [1111] };
    c.messages.push({ id: 'mine', sender: 1111, from: 1111, text: 'from Alice', time: Date.now() + 1 });
    await saveConvos();
  }, KEY);
  const server = await p.evaluate(KEY => Object.values(__fake.get(KEY + '/messages')), KEY);
  const has = id => server.some(m => m.id === id);
  ok(has('mine'), 'my message is saved');
  ok(has('theirs'), 'a message that arrived meanwhile is not overwritten', server.map(m => m.text));
  ok(server[0].reactions && server[0].reactions['👍'] && server[0].reactions['❤️'], 'both reactions on one message are kept', server[0].reactions);
  ok(await p.evaluate(() => convoByKey('dm_1111_2222').messages.some(m => m.id === 'theirs')), 'their message shows here too');
  // Deleting still deletes, and the next save must not undo theirs.
  await p.evaluate(async () => { const c = convoByKey('dm_1111_2222'); c.messages = c.messages.filter(m => m.id !== 'mine'); await saveConvos(); });
  const after = await p.evaluate(KEY => Object.values(__fake.get(KEY + '/messages')).map(m => m.id), KEY);
  ok(!after.includes('mine') && after.includes('theirs'), 'a delete stays deleted and their message stays', after);
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); process.exit(failed ? 1 : 0);
})();
