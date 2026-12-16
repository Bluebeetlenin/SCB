// Logic tests for games, the Cloudy assistant's name matching and voice/text channels.
// Cloudy must never message or call a guessed person: ambiguity returns nobody.
// Run: node scripts/local-test/features-logic.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, ctx, errs } = await openApp(b);
  const T = (fn, ...a) => p.evaluate(([f, a]) => (0, eval)('(' + f + ')').apply(null, a), [fn.toString(), a]);

  console.log('tic-tac-toe');
  ok(await T(() => tttWinner(['X', 'X', 'X', null, 'O', 'O', null, null, null])) === 'X', 'a full top row wins');
  ok(await T(() => tttWinner(['O', null, 'X', 'O', 'X', null, 'O', null, null])) === 'O', 'a column wins');
  ok(await T(() => tttWinner(['X', 'O', null, 'O', 'X', null, null, null, 'X'])) === 'X', 'a diagonal wins');
  ok(await T(() => tttWinner(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X'])) === 'draw', 'a full board with no line is a draw');
  ok(await T(() => tttWinner(['X', 'O', null, null, null, null, null, null, null])) === null, 'a game in progress has no winner yet');
  ok(await T(() => gameHasPlayer({ players: [1111, 2222] }, 1111) && !gameHasPlayer({ players: [1111] }, 2222) && !gameHasPlayer(null, 1) && !gameHasPlayer({}, 1)), 'who is playing is checked safely, including empty games');

  console.log('Cloudy hears the wake word');
  const cmd = s => T(x => extractCloudyCommand(x), s);
  ok(await cmd('hey cloudy call bob') === 'call bob', '"hey cloudy call bob" gives "call bob"');
  ok(await cmd('okay claudia, open the chat with bob') === 'open the chat with bob', 'a misheard "claudia" still works');
  ok(await cmd('cloud e send hi') === 'send hi', '"cloud e" split by the microphone is joined');
  ok(await cmd('call bob') === null, 'no wake word: nothing is heard as a command');
  ok(await cmd('I was talking about something else entirely and then said cloudy call bob') === null, 'a wake word far into a sentence is ignored');

  console.log('Cloudy finds people (never guesses)');
  ok(await T(() => _cloudyDistance('bob', 'bob') === 0 && _cloudyDistance('bob', 'bobb') === 1 && _cloudyDistance('', 'abc') === 3), 'letter distance is right');
  await T(() => { contacts.push({ type: 'dm', number: 5551, name: 'Sam Smith', key: 'dm_1111_5551' }, { type: 'dm', number: 5552, name: 'Sam Jones', key: 'dm_1111_5552' }); });
  ok(await T(() => (cloudyFindContact('bob builder') || {}).number) === 2222, 'finds one person by full name');
  ok(await T(() => (cloudyFindContact('bob') || {}).number) === 2222, 'finds one person by the start of a word in the name');
  ok(await T(() => cloudyFindContact('sam')) === null && (await T(() => _cloudyAmbiguous.slice().sort().join('|'))) === 'Sam Jones|Sam Smith', 'two Sams: picks nobody and remembers both');
  ok(await T(() => (cloudyFindContact('sam smith') || {}).number) === 5551, 'the full name settles it');
  ok(await T(() => cloudyFindContact('zzzz')) === null, 'an unknown name finds nobody');
  ok(await T(() => (cloudyFindContact('bobb builder', true) || {}).number) === 2222 && await T(() => cloudyFindContact('bobb builder', false)) === null, 'a misheard letter is forgiven only when opening chats (close = true), never for messages or calls');
  ok(await T(() => cloudyFindContact('') === null && cloudyFindContact('   ') === null), 'an empty name finds nobody');
  ok(await T(() => !cloudyFindContact('friday crew')), 'groups are never matched as people');
  ok(await T(() => { const c = contacts.find(x => x && x.key === 'dm_1111_2222'); activeConvo = { key: c.key }; const r = cloudyFindContact('them'); return !!r && r.key === c.key; }), '"them" means the chat that is open');

  console.log('channels');
  ok(await T(() => { const c = { isServer: false }; return ensureChannels(c) === true && c.channels.map(x => x.id).join() === 'general,voice' && ensureChannels(c) === false; }), 'a group gets general and voice once, and is not changed again');
  ok(await T(() => { const c = { isServer: true }; ensureChannels(c); return c.channels.map(x => x.id).join() === 'general,announcements,voice'; }), 'a server also gets announcements');
  ok(await T(() => sortedChannels({ channels: [{ id: 'b', order: 2 }, { id: 'a', order: 1 }, { id: 'c' }] }).map(x => x.id).join()) === 'c,a,b' && await T(() => sortedChannels({}).length) === 0, 'channels sort by order and tolerate none');
  ok(await T(() => pickDefaultChannel({ channels: [{ id: 'v', type: 'voice', order: 0 }, { id: 't', type: 'text', order: 1 }] })) === 't', 'the default is the first text channel, not a voice one');
  ok(await T(() => pickDefaultChannel({ channels: [{ id: 'only', type: 'voice', order: 0 }] })) === 'only', 'with only a voice channel, that is the default');
  ok(await T(() => voicePath('grp_a.b/c$d', 'general')) === 'voice/grp_a_b_c_d_general', 'a voice room path has no dots, slashes or symbols from the chat key');

  ok(errs.length === 0, 'no uncaught errors' + (errs[0] ? ': ' + errs[0] : ''));
  await ctx.close(); await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
