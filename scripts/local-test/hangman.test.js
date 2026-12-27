// Hangman: starts with clue letters, and a player can type the answer on desktop and phone.
// Run: node scripts/local-test/hangman.test.js
const { chromium } = require('playwright'); const h = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [name, viewport, touch] of [['desktop', { width: 1280, height: 800 }, false], ['phone', { width: 390, height: 844 }, true]]) {
    const { p, errs, ctx } = await h.openApp(b, { viewport, touch });
    await p.evaluate(() => openChat(contacts.find(x => x && x.key === 'dm_1111_2222'))); await p.waitForTimeout(800);
    const clues = await p.evaluate(() => [hangmanClues('CAT'), hangmanClues('ELEPHANT'), hangmanClues('AA')].map(c => c.length));
    ok(clues.join() === '1,2,0', name + ': clue letters given, never the whole word (' + clues + ')');
    await p.evaluate(async () => {
      const c = convosCache.find(x => x && x.key === activeConvo.key);
      c.messages.push({ id: 'hm', from: 2222, time: Date.now(), seen: [], game: { type: 'hangman', id: 'g', phase: 'playing', hostId: 2222, setterId: 2222, word: 'ROCKET', players: [2222], guessed: ['C'], wrong: 0, maxWrong: 6 } });
      await saveConvos(); lastMsgHash = ''; renderMessages(c.messages);
    });
    const card = p.locator('.game-card').last();
    ok((await card.locator('.game-status').textContent()).includes('C'), name + ': the clue letter is shown');
    await card.getByRole('button', { name: 'Join to guess' }).click(); await p.waitForTimeout(600);
    const input = p.locator('.hangman-answer').last();
    await input.fill('rabbit'); await input.press('Enter'); await p.waitForTimeout(600);
    ok(await p.evaluate(() => gameMsgOf('hm').game.wrong) === 1, name + ': a wrong answer costs one guess');
    await p.locator('.hangman-answer').last().fill('rocket');
    await p.locator('.game-card').last().getByRole('button', { name: 'Guess', exact: true }).click(); await p.waitForTimeout(600);
    ok((await p.locator('.game-card').last().textContent()).includes('solved it'), name + ': the right answer wins');
    if (process.env.SHOT && name === 'phone') {
      await p.evaluate(() => { const g = gameMsgOf('hm').game; g.winnerIds = []; g.guessed = ['C']; lastMsgHash = ''; renderMessages(convosCache.find(x => x && x.key === activeConvo.key).messages); });
      await p.waitForTimeout(500); await p.locator('.game-card').last().screenshot({ path: process.env.SHOT });
    }
    ok(errs.length === 0, name + ': no page errors' + (errs[0] ? ': ' + errs[0] : ''));
    await ctx.close();
  }
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
