// Old and broken records: chats and accounts saved before today's fields existed.
const { chromium } = require('playwright'); const L = require('./lib');
const t = Date.now() - 86400000;
const dm = (key, messages, extra = {}) => ({ key, type: 'dm', participants: [1111, 2222], memberSet: { 1111: true, 2222: true }, messages, ...extra });
const cases = {
  'no time, no sender': { a: { id: 'a', text: 'bare message' } },
  'numbers saved as text': { a: { id: 'a', from: '2222', time: String(t), text: 'text types' } },
  'gaps in the list': { 0: { id: 'a', from: 2222, time: t, text: 'first' }, 7: { id: 'b', from: 1111, time: t + 1, text: 'eighth' } },
  'sender who no longer exists': { a: { id: 'a', from: 9999, time: t, text: 'ghost', replyTo: 'nothing' } },
  'odd reactions and seen': { a: { id: 'a', from: 2222, time: t, text: 'odd', reactions: { '👍': { 0: 1111 } }, seen: { 0: 1111 } } },
  'half-saved games': { a: { id: 'a', from: 2222, time: t, game: { type: 'tictactoe' } }, b: { id: 'b', from: 2222, time: t + 1, game: { type: 'hangman', word: 'CAT' } }, c: { id: 'c', from: 2222, time: t + 2, game: { type: 'werewolf' } } },
  'empty file, poll and event': { a: { id: 'a', from: 2222, time: t, file: {} }, b: { id: 'b', from: 2222, time: t + 1, poll: {} }, c: { id: 'c', from: 2222, time: t + 2, event: {} } },
};
(async () => {
  const b = await chromium.launch();
  for (const [name, messages] of Object.entries(cases)) {
    const { p, ctx, errs } = await L.openApp(b, { seed: { 'conversations/dm_1111_2222': dm('dm_1111_2222', messages), 'users/3333': { number: 3333 }, 'conversations/grp_one': { key: 'grp_one', type: 'group', participants: [1111, 3333], memberSet: { 1111: true, 3333: true } } } });
    let thrown = '';
    for (const key of ['dm_1111_2222', 'grp_one']) await L.openChat(p, key).catch(e => { thrown = e.message.split('\n')[0]; });
    await L.openChat(p, 'dm_1111_2222').catch(() => {});
    const broken = await p.evaluate(() => (document.getElementById('messages-wrap').innerText.match(/SCB-MSG-15/g) || []).length);
    L.ok(!thrown && !errs.length && !broken, name, thrown || errs[0] || broken + ' message(s) could not be drawn');
    await ctx.close();
  }
  await b.close(); L.done();
})().catch(L.crash);
