// Adding or removing a member waits for encryption keys. A message or a refresh that arrives meanwhile must not undo it.
// Run: node scripts/local-test/keep-changes.test.js
const engine = require('playwright')[process.env.SCB_TEST_ENGINE || 'chromium']; const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? ' ' + JSON.stringify(x).slice(0, 700) : '')); if (!c) failed++; };
const K = 'grp_one', group = nums => ({ key: K, type: 'group', name: 'Trio', participants: nums, members: nums, memberSet: Object.fromEntries(nums.map(n => [n, true])), admins: [1111], messages: [{ id: 'm1', from: 2222, time: Date.now() - 9000, text: 'hi' }], channels: [{ id: 'general', name: 'general', type: 'text' }] });
const ways = {
  'a message arrives': async () => { const l = Object.values(S().messages || {}); await fbdb.ref('conversations/' + K + '/messages/' + l.length).set({ id: 'new1', from: 2222, time: Date.now(), text: 'while you wait' }); await W(350); },
  'the list is refreshed': async () => { getConvos(); await W(350); },
  'a refresh was already running': async () => { await W(500); }, // started before the change, see below
};
const act = {
  kick: () => { memberCtxTarget = 3333; return memberCtxAction('remove'); },
  ban: () => { memberCtxTarget = 3333; return memberCtxAction('ban'); },
  leave: () => leaveGroup(),
  approve: () => approveJoinRequest(4444),
};
(async () => {
  const b = await engine.launch();
  const run = async (what, way) => {
    const g = group([1111, 2222, 3333]); if (what === 'approve') Object.assign(g, { isServer: true, joinRequests: [{ number: 4444, name: 'Dave', time: 1 }] });
    const { p, errs } = await openApp(b, { seed: { ['conversations/' + K]: g } });
    const r = await p.evaluate(async ([what, way, during, action]) => {
      window.K = 'grp_one'; window.W = ms => new Promise(r => setTimeout(r, ms)); window.S = () => __fake.get('conversations/' + K); window.confirm = () => true;
      await getConvos(); syncContactsFromConvos(); await openChat(contacts.find(c => c.key === K)); await W(900); startConvoRealtime(); await W(200);
      const meanwhile = (0, eval)('(' + during + ')'), go = (0, eval)('(' + action + ')'), copy = JSON.stringify((S().wrappedKeys || {})[2222]), out = {}; let hit = 0;
      // Keys take a while: use that time for the other change.
      const slow = f => async (...a) => { if (!hit++) await meanwhile(); return f(...a); };
      makeGroupKeyBundle = slow(makeGroupKeyBundle); _groupKeyCopyFor = slow(_groupKeyCopyFor);
      if (/already/.test(way)) { const f = mtFill; mtFill = async x => { mtFill = f; await W(250); return f(x); }; getConvos(); await W(60); }
      await go(); await W(700); const s = S(); out.hit = hit; out.members = (s.members || []).join(); out.set = Object.keys(s.memberSet || {}).join(); out.newKey = JSON.stringify((s.wrappedKeys || {})[2222]) !== copy; out.gone = !(s.wrappedKeys || {})[3333];
      out.banned = (s.banned || []).join(); out.dave = !!(s.wrappedKeys || {})[4444]; out.asks = Object.keys(s.joinRequests || {}).length; out.msg = Object.values(s.messages || {}).some(m => m && m.id === 'new1'); await W(200);
      const c = convosCache.find(c => c.key === K); out.here = c ? c.members.join() : ''; out.shown = !!c && Object.values(c.messages || {}).some(m => m && m.id === 'new1'); return out;
    }, [what, way, String(ways[way]), String(act[what])]).catch(e => ({ e: e.message.slice(0, 300) }));
    const want = { kick: '1111,2222', ban: '1111,2222', leave: '2222,3333', approve: '1111,2222,3333,4444' }[what], removes = what === 'kick' || what === 'ban';
    ok(r.hit && r.members === want && r.set === want && (what === 'leave' || r.here === want) && (what === 'approve' ? r.dave && !r.asks : r.newKey) && (!removes || r.gone) && (what !== 'ban' || r.banned === '3333'), what + ' is saved when ' + way, r);
    if (/arrives/.test(way)) ok(r.msg && (what === 'leave' || r.shown), what + ': and the message is kept', r);
    if (errs.length) ok(false, 'no page errors ' + errs.join(' | ')); await p.context().close();
  };
  const late = async live => { // someone who came in after the last full refresh, or before the group's first key was read back
    const { p } = await openApp(b, { seed: { ['conversations/' + K]: group(live ? [1111, 2222] : [1111, 2222, 3333]) } });
    const r = await p.evaluate(async live => { const K = 'grp_one', W = ms => new Promise(r => setTimeout(r, ms)), S = () => __fake.get('conversations/' + K); window.confirm = () => true;
      stopConvoRealtime(); await getConvos(); syncContactsFromConvos(); await openChat(contacts.find(c => c.key === K)); await W(900);
      if (live) { startConvoRealtime(); await W(300); await fbdb.ref('conversations/' + K).update({ participants: [1111, 2222, 3333], members: [1111, 2222, 3333], 'memberSet/3333': true, 'wrappedKeys/3333': { ct: 'x', iv: 'y', by: 2222 } }); await W(500); }
      const had = !!(S().wrappedKeys || {})[3333]; memberCtxTarget = 3333; await memberCtxAction('remove'); await W(400); const s = S(); return { had, members: s.members.join(), set: Object.keys(s.memberSet).join(), left: !!s.wrappedKeys[3333] }; }, live).catch(e => ({ e: e.message.slice(0, 300) }));
    ok(r.had && r.members === '1111,2222' && r.set === '1111,2222' && !r.left, live ? 'someone who has just joined can be removed' : 'someone removed right after the first key was made has no copy left', r); await p.context().close(); };
  await Promise.all([late(true), late(false)]);
  const todo = Object.keys(act).flatMap(a => Object.keys(ways).map(w => [a, w])), lane = async () => { for (let t; (t = todo.shift());) await run(...t).catch(e => ok(false, t.join(', ') + ' ran: ' + e.message.slice(0, 300))); };
  await Promise.all([lane(), lane()]); await b.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
