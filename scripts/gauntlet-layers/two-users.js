// Two people at once: two browsers, with every database write copied from one fake backend to the other.
const { chromium } = require('playwright'); const L = require('./lib');
const cursor = new Map();
async function relay(from, to) {
  const { writes, end } = await from.evaluate(c => ({ end: __fake.log.length, writes: __fake.log.slice(c).filter(x => !x.relayed && !x.op.startsWith('read') && x.op !== 'listen').map(x => [x.path, __fake.get(x.path)]) }), cursor.get(from) || 0);
  cursor.set(from, end);
  await to.evaluate(async writes => { for (const [path, value] of writes) { const done = firebase.database().ref(path).set(value); __fake.log[__fake.log.length - 1].relayed = true; await done; } }, writes);
  await to.waitForTimeout(700);
}
(async () => {
  const b = await chromium.launch();
  const a = await L.openApp(b), bob = await L.openApp(b, { who: 2222, viewport: { width: 390, height: 844 } });
  // openApp makes up a key for everyone but the person signed in, so give each side the other's real one.
  const keyOf = (p, n) => p.evaluate(async n => { for (let i = 0; i < 50 && !localStorage.getItem('cc_e2e_priv_' + n); i++) await new Promise(r => setTimeout(r, 100)); return __fake.get('users/' + n + '/pubkey'); }, n);
  const keys = { 1111: await keyOf(a.p, 1111), 2222: await keyOf(bob.p, 2222) };
  L.ok(keys[1111] && keys[2222], 'both people have an encryption key');
  for (const [p, n] of [[a.p, 2222], [bob.p, 1111]]) await p.evaluate(async ([n, k]) => { await firebase.database().ref('users/' + n + '/pubkey').set(k); await getUsers(); await new Promise(r => setTimeout(r, 300)); }, [n, keys[n]]);
  cursor.set(a.p, await a.p.evaluate(() => __fake.log.length)); cursor.set(bob.p, await bob.p.evaluate(() => __fake.log.length));
  await L.openChat(a.p, 'dm_1111_2222'); await L.openChat(bob.p, 'dm_1111_2222');
  await a.p.fill('#msg-input', 'hello from alice'); await a.p.evaluate(() => sendMsg()); await a.p.waitForTimeout(600); await relay(a.p, bob.p);
  L.ok(/hello from alice/.test(await L.chatText(bob.p)), 'Bob sees what Alice sends');
  await bob.p.fill('#msg-input', 'hi alice, bob here'); await bob.p.evaluate(() => sendMsg()); await bob.p.waitForTimeout(600); await relay(bob.p, a.p);
  L.ok(/bob here/.test(await L.chatText(a.p)), 'Alice sees the reply');
  L.ok(/hello from alice/.test(await L.chatText(a.p)), 'the reply does not wipe the earlier message');
  await bob.p.evaluate(async () => { const m = convoByKey('dm_1111_2222').messages.find(m => msgText(m) === 'hello from alice' || (m.from === 1111 && m.ctext)); await addReaction(m, '👍'); }); await bob.p.waitForTimeout(600); await relay(bob.p, a.p);
  L.ok(await a.p.evaluate(() => convoByKey('dm_1111_2222').messages.some(m => m.reactions && m.reactions['👍'] && m.reactions['👍'].includes(2222))), "Alice gets Bob's reaction");
  await a.p.evaluate(() => pickGame('tictactoe')); await a.p.waitForTimeout(700); await relay(a.p, bob.p);
  const id = await a.p.evaluate(() => (convoByKey('dm_1111_2222').messages.find(m => m.game) || {}).id);
  await a.p.evaluate(id => playGameMove(id, 0), id); await a.p.waitForTimeout(600); await relay(a.p, bob.p);
  await bob.p.evaluate(id => playGameMove(id, 4), id); await bob.p.waitForTimeout(600); await relay(bob.p, a.p);
  const board = await a.p.evaluate(id => (gameMsgOf(id).game.board || []).join(','), id);
  L.ok(board.startsWith('X') && board.split(',')[4] === 'O', 'a game move from each side reaches the other', board);
  L.ok(!a.errs.length && !bob.errs.length, 'no script errors on either side', a.errs[0] || bob.errs[0]);
  await b.close(); L.done();
})().catch(L.crash);
