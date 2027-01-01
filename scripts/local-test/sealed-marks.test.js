// Reactions, votes, event replies, games and system lines are stored encrypted (flag seal_extras). Fake backend.
// Checks what is stored, not only what the screen shows. Run: node scripts/local-test/sealed-marks.test.js
const engine = require('playwright')[process.env.SCB_TEST_ENGINE || 'chromium']; const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? ' ' + JSON.stringify(x).slice(0, 700) : '')); if (!c) failed++; };
const now = Date.now(), DM = 'dm_1111_2222', GRP = 'grp_one';
const chat = (key, nums, more) => ({ key, participants: nums, members: nums, memberSet: Object.fromEntries(nums.map(n => [n, true])), ...more });
const seed = (dm, flags = { msg_tree: true, seal_extras: true }) => ({ 'admin_site/feature_flags': flags,
  ['conversations/' + DM]: chat(DM, [1111, 2222], { type: 'dm' }), ['conversations/' + GRP]: chat(GRP, [1111, 2222, 3333], { type: 'group', name: 'Friday crew', admins: [1111] }), ['chat_messages/' + DM]: dm });
const m = (id, more = {}) => ({ id, from: 2222, time: now - 60000 + Object.keys(id).length, text: 'hello', o: 'general|' + (now - 60000 + Object.keys(id).length), ...more });
const poll = { question: 'Lunch?', creator: 2222, options: [{ text: 'Yes' }, { text: 'No' }] };
const dm = () => ({ a: m('a'), pl: m('pl', { poll }), ev: m('ev', { evt: JSON.stringify({ title: 'Party', start: now + 864e5, place: '' }) }),
  gm: m('gm', { game: { type: 'tictactoe', id: 'g_1', board: { 4: 2222 }, players: [1111, 2222], turn: 1111 } }) });
const HELPERS = `window.W = ms => new Promise(r => setTimeout(r, ms)); window.C = () => convoByKey('${DM}'); window.M = id => C().messages.find(m => m.id === id);
  window.T = id => 'chat_messages/${DM}/' + id; window.other = (id, k, w, v) => _mtSealValue(C(), id, k, String(w), v);
  window.fresh = async () => { await getConvos(); await W(300); };`;
const start = async (b, s) => { const x = await openApp(b, { seed: s }); await x.p.evaluate(HELPERS); await x.p.evaluate(async () => { acceptedRequests[C().key] = true; await openChat(contacts.find(c => c.number === 2222)); await W(700); }); return x; };
const tests = {
  async stored(b) {
    const { p, errs } = await start(b, seed(dm()));
    const r = await p.evaluate(async () => {
      const out = {}, get = id => __fake.get(T(id));
      await addReaction(M('a'), '🦄'); out.react = get('a'); await votePoll('pl', 1); out.vote = get('pl');
      await answerEvent('ev', 'yes'); out.rsvp = get('ev');
      M('gm').game.board[0] = 1111; M('gm').game.turn = 2222; await saveGame(); out.game = get('gm');
      _addSystemMessage(C(), 'Zelda joined'); await saveConvos(); const all = __fake.get(T('').slice(0, -1)); out.sys = Object.values(all).find(x => x.type === 'system'); out.sysTime = out.sys && out.sys.time;
      const size = async v => atob((await _mtSealValue(C(), 'a', 'r', '1111', v)).ct).length; out.sizes = [await size(['👍']), await size(['👨‍👩‍👧‍👦']), await size([])];
      await W(500); await fresh(); await decryptConvoMessages(C()); const s = C().messages.find(x => x.type === 'system');
      out.back = { r: M('a').reactions, v: M('pl').poll.options.map(o => o.votes), e: M('ev').rsvp, g: M('gm').game.board, turn: M('gm').game.turn, s: msgText(s) };
      lastMsgHash = ''; renderMessages(C().messages); out.screen = document.getElementById('messages-wrap').textContent; return out; });
    const txt = JSON.stringify([r.react, r.vote, r.rsvp, r.game, r.sys]);
    ok(r.react.xr && r.react.xr[1111] && !r.react.reactions && !txt.includes('🦄'), 'a reaction is stored encrypted', r.react);
    ok(r.vote.xv && r.vote.xv[1111] && !r.vote.votes, 'a vote is stored encrypted', r.vote); ok(r.rsvp.xe && r.rsvp.xe[1111] && !r.rsvp.rsvp, 'an event reply is stored encrypted', r.rsvp);
    ok(r.game.xg && r.game.xg.v === 1 && !r.game.game && !/tictactoe|board/.test(txt), 'a running game is encrypted at its next move, and the readable one goes', r.game);
    ok(r.sys && r.sys.ctext && !r.sys.text && !txt.includes('Zelda'), 'a line about the group is encrypted', r.sys);
    ok(new Set(r.sizes).size === 1, 'the length says nothing about the choice', r.sizes);
    ok(r.back.r['🦄'] && r.back.r['🦄'][0] === 1111 && r.back.v[1][0] === 1111 && r.back.e.u1111 === 'yes' && r.back.g[0] === 1111 && r.back.g[4] === 2222 && r.back.turn === 2222 && r.back.s === 'Zelda joined', 'all of it comes back after a reload', r.back);
    ok(/🦄/.test(r.screen) && /Zelda joined/.test(r.screen), 'and shows on screen');
    const c = await p.evaluate(async () => { const out = {}, get = id => __fake.get(T(id)); // change your mind
      await addReaction(M('a'), '👍'); await W(300); out.two = Object.keys(M('a').reactions).sort(); await addReaction(M('a'), '🦄'); await addReaction(M('a'), '👍'); out.none = get('a');
      await votePoll('pl', 0); await W(300); await fresh(); out.votes = M('pl').poll.options.map(o => o.votes.length); await answerEvent('ev', 'yes'); out.ev = get('ev'); return out; });
    ok(c.two.length === 2 && !c.none.xr && c.votes.join() === '1,0' && !c.ev.xe, 'changing and taking back works', c);
    const g = await p.evaluate(async () => { const orig = window.pickOpponentPrompt; await pickGame('tictactoe'); await W(200); const x = Object.values(__fake.get(T('').slice(0, -1))).filter(m => m.from === 1111 && (m.game || m.xg)); return x.map(m => ({ v: m.xg && m.xg.v, plain: !!m.game })); });
    ok(g.length === 1 && g[0].v === 1 && !g[0].plain, 'a new game starts encrypted', g);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
  async together(b) { // both sides change things before hearing from each other
    const { p, errs } = await start(b, seed(dm()));
    const r = await p.evaluate(async () => {
      const out = {}; M('gm').game.board[0] = 1111; await saveGame(); await W(300); stopConvoRealtime();
      const base = JSON.parse(JSON.stringify(M('gm').game)), them = { ...base, board: { ...base.board, 8: 2222 }, turn: 1111 };
      await fbdb.ref(T('gm') + '/xg').set({ v: 2, ...await other('gm', 'g', 2, them) }); await fbdb.ref(T('a') + '/xr/2222').set(await other('a', 'r', 2222, ['🐸'])); await fbdb.ref(T('pl') + '/xv/2222').set(await other('pl', 'v', 2222, [0]));
      M('gm').game.board[1] = 1111; await saveGame(); await addReaction(M('a'), '🐸'); await votePoll('pl', 1);
      _mtOpened.clear(); startConvoRealtime(); await fresh(); await decryptConvoMessages(C()); await W(400);
      out.v = __fake.get(T('gm') + '/xg/v'); out.board = { ...M('gm').game.board }; out.frog = M('a').reactions['🐸']; out.votes = M('pl').poll.options.map(o => o.votes.join());
      // Beaten to the save itself: the first try is refused, the second includes both moves.
      const ref = fbdb.ref, late = { ...M('gm').game, board: { ...M('gm').game.board, 7: 2222 } }; let once = true;
      window._realSeal = _mtSealValue; const sealed = { v: 4, ...await other('gm', 'g', 4, late) };
      const real = sealForChat; window.sealForChat = async (...a) => { const x = await real(...a); if (once && /"k":"g"/.test(a[1])) { once = false; __fake.seed({ [T('gm') + '/xg']: sealed }); } return x; };
      M('gm').game.board[2] = 1111; await saveGame(); window.sealForChat = real; await W(300); await fresh(); await W(300);
      out.v2 = __fake.get(T('gm') + '/xg/v'); out.board2 = { ...M('gm').game.board }; return out; });
    ok(r.v === 3 && r.board && r.board[0] === 1111 && r.board[1] === 1111 && r.board[8] === 2222, 'two moves at once are both kept', r);
    ok(r.frog && r.frog.length === 2 && r.votes.join('/') === '2222/1111', 'reactions and votes by both are kept', r);
    ok(r.v2 === 5 && r.board2[2] === 1111 && r.board2[7] === 2222, 'a move saved on an old board is applied to the new one', r);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
  async tricks(b) {
    const { p, errs } = await start(b, seed(dm()));
    const r = await p.evaluate(async () => { const out = {};
      const x = await other('a', 'r', 2222, ['🐍']); await fbdb.ref(T('pl') + '/xr/2222').set(x); await fbdb.ref(T('a') + '/xr/3333').set(x); await fbdb.ref(T('ev') + '/xr/2222').set({ ct: 'AAAA', iv: 'AAAAAAAAAAAAAAAA' });
      await fbdb.ref(T('ev') + '/xe/2222').set(await other('ev', 'e', 2222, '<img src=x onerror=window.__pwn=1>')); await fbdb.ref(T('pl') + '/xv/2222').set(await other('pl', 'v', 2222, [99, -1, 'x', 1]));
      await W(400); out.moved = !!(M('pl').reactions || {})['🐍']; out.person = !!(M('a').reactions || {})['🐍']; out.ev = M('ev').rsvp || {}; out.votes = M('pl').poll.options.map(o => o.votes.join()); out.alive = !!M('ev'); return out; });
    ok(!r.moved && !r.person, 'a mark copied to another message or person is ignored', r); ok(r.alive && !Object.values(r.ev).some(v => /</.test(v)) && r.votes.join('/') === '/2222', 'junk inside is dropped', r);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
  async old(b) { // readable marks from before, and the flag going off again
    const d = dm(); d.a.reactions = { '👍': { 1111: true, 2222: true } }; d.pl.votes = { o0: { 1111: true, 2222: true } }; d.ev.rsvp = { u1111: 'no', u2222: 'yes' };
    const { p, errs } = await start(b, seed(d));
    const r = await p.evaluate(async () => { await W(600); return { a: __fake.get(T('a')), pl: __fake.get(T('pl')), ev: __fake.get(T('ev')), mem: M('a').reactions['👍'], votes: M('pl').poll.options[0].votes, e: M('ev').rsvp }; });
    ok(r.a.xr[1111] && !r.a.reactions['👍'][1111] && r.a.reactions['👍'][2222] && r.pl.xv[1111] && !r.pl.votes.o0[1111] && r.ev.xe[1111] && !r.ev.rsvp.u1111, 'opening a chat encrypts your own older marks and leaves theirs', r);
    ok(r.mem.length === 2 && r.votes.length === 2 && r.e.u1111 === 'no' && r.e.u2222 === 'yes', 'nobody\'s mark is lost by it', r);
    const f = await p.evaluate(async () => { _featureFlagsCache.seal_extras = false; await addReaction(M('a'), '🌵'); await votePoll('pl', 1); await addReaction(M('ev'), '🌵'); const out = { a: __fake.get(T('a')), ev: __fake.get(T('ev')) }; await W(300); await fresh(); out.mem = Object.keys(M('a').reactions).sort(); out.votes = M('pl').poll.options.map(o => o.votes.join()); return out; });
    ok(!JSON.stringify(f.a).includes('🌵') && f.mem.length === 2 && f.votes.join('/') === '2222/1111', 'with the flag off, marks already encrypted stay so and still change', f);
    ok(f.ev.reactions && f.ev.reactions['🌵'][1111] === true, 'and new ones are stored the old way', f.ev);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
  async live(b) { // somebody votes on an encrypted poll while it is on screen, stored either way
    for (const sealed of [true, false]) {
      const { p } = await start(b, seed(dm(), { msg_tree: true, seal_extras: sealed }));
      const r = await p.evaluate(async sealed => { const t = Date.now(), cq = await sealForChat(C(), 'Lunch?'), options = [{ ctext: await sealForChat(C(), 'Yes') }, { ctext: await sealForChat(C(), 'No') }];
        await fbdb.ref(T('cp')).set({ id: 'cp', from: 2222, time: t, o: 'general|' + t, cpoll: { cq, options, creator: 2222 } }); await W(800);
        const votes = () => [...document.querySelectorAll('[data-msg-id="cp"] .poll-card')].map(x => x.textContent).join(), set = async v => { await fbdb.ref(T('cp')).update(sealed ? { 'xv/2222': await other('cp', 'v', 2222, [v]) } : { votes: { ['o' + v]: { 2222: true } } }); await W(700); return msgPollData(M('cp')).options.map(o => o.votes.join()).join('/'); };
        const before = votes(); return { one: await set(1), two: await set(0), changed: before !== votes() }; }, sealed);
      ok(r.one === '/2222' && r.two === '2222/' && r.changed, 'a vote by someone else shows by itself, ' + (sealed ? 'encrypted' : 'readable'), r);
    }
  },
  async nokey(b) {
    const s = seed(dm()); s['users/2222/pubkey'] = null;
    const { p, errs } = await start(b, s);
    const r = await p.evaluate(async () => { const toasts = []; window.showToast = (t, d) => toasts.push(t + ' ' + d); Object.keys(_dmAesCache).forEach(k => delete _dmAesCache[k]); Object.keys(_pubKeyCache).forEach(k => delete _pubKeyCache[k]); (lookupUser(2222) || {}).pubkey = null;
      if (await getConvoAesKey(C())) return { skip: true };
      let threw = ''; try { await addReaction(M('a'), '🦄'); } catch (e) { threw = e.message; } _addSystemMessage(C(), 'Zelda joined'); let sys = 'ok'; try { await saveConvos(); } catch (e) { sys = e.message; }
      return { threw, toast: toasts.join('|'), sys, stored: JSON.stringify(__fake.get(T('').slice(0, -1))) }; });
    ok(!r.skip && !r.threw && /sign in once/.test(r.toast) && !r.stored.includes('🦄'), 'without a key a reaction is not sent readable, and the person is told', r);
    ok(r.sys === 'ok' && !r.stored.includes('Zelda'), 'a line about the group is left out without stopping the save', r);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
};
(async () => { const b = await engine.launch(); const only = process.argv[2];
  await Promise.all(Object.entries(tests).filter(([n]) => !only || n === only).map(async ([n, t]) => { try { await t(b); } catch (e) { ok(false, n + ' stopped: ' + e.message.split('\n').slice(0, 2).join(' ')); } }));
  await b.close(); process.exit(failed ? 1 : 0); })();
