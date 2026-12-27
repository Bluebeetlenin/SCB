// A game read back from the database has lost its empty lists. Every game card must still draw.
// Run: node scripts/local-test/game-cards.test.js
const { chromium } = require('playwright'); const h = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const { p, errs } = await h.openApp(b, { viewport: { width: 1280, height: 800 } });
  await p.evaluate(() => openChat(contacts.find(x => x && x.key === 'dm_1111_2222'))); await p.waitForTimeout(800);
  const cases = [['tictactoe', ''], ['hangman', 'playing'], ['trivia', 'playing'], ['typingrace', 'racing'], ['typingrace', 'ended'], ['werewolf', 'night'], ['werewolf', 'day']];
  for (const [type, phase] of cases) {
    const err = await p.evaluate(([type, phase]) => {
      const game = { type, id: 'g', phase, players: [1111, 2222], hostId: 1111, setterId: 2222, word: 'CAT', sentence: 'hello there', startAt: 1, round: 1, roundIdx: 0, maxWrong: 6 };
      if (type === 'werewolf') { game.roles = { 1111: 'werewolf', 2222: 'villager' }; game.alive = { 1111: true, 2222: true }; }
      try { const body = document.createElement('div'); renderGame(game, 'm1', body); return body.children.length ? '' : 'nothing drawn'; } catch (e) { return e.message; }
    }, [type, phase]);
    ok(!err, type + ' ' + phase + (err ? ': ' + err : ''));
  }
  ok(errs.length === 0, 'no page errors' + (errs[0] ? ': ' + errs[0] : ''));
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
