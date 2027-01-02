// Messages stored one by one (flag msg_tree): loading, saving, scrolling back, live changes. Fake backend.
const engine = require('playwright')[process.env.SCB_TEST_ENGINE || 'chromium']; const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) failed++; };
const DM = 'dm_1111_2222', GRP = 'grp_one';
const now = Date.now();
const many = (n, from, start, extra = {}, tag = 'x') => Object.fromEntries(Array.from({ length: n }, (_, i) => { const time = start + i * 1000; return [tag + i, { id: tag + i, from, time, text: tag + ' ' + i, o: (extra.channelId || 'general') + '|' + time, ...extra }]; }));
const seed = (dm, grp = {}, more = {}) => ({ 'admin_site/feature_flags': { msg_tree: true },
  ['conversations/' + DM]: { key: DM, type: 'dm', participants: [1111, 2222], memberSet: { 1111: true, 2222: true }, messages: { old: { id: 'old', from: 2222, time: 1000, text: 'old copy' } } },
  ['conversations/' + GRP]: { key: GRP, type: 'group', name: 'Friday crew', participants: [1111, 2222, 3333], members: [1111, 2222, 3333], memberSet: { 1111: true, 2222: true, 3333: true }, admins: [1111], channels: [{ id: 'general', name: 'general', type: 'text' }, { id: 'quiet', name: 'quiet', type: 'text' }] },
  ['chat_messages/' + DM]: dm, ['chat_messages/' + GRP]: grp, ...more });
const tests = {
  async basics(b) {
    const { p, errs } = await openApp(b, { seed: seed({ a: { id: 'a', from: 2222, time: now - 5000, text: 'hello', o: 'general|' + (now - 5000), reactions: { '👍': { 2222: true } } } }) });
    const S = path => p.evaluate(path => __fake.get(path), path);
    const save = fn => p.evaluate(fn);
    ok(await p.evaluate(() => convoByKey('dm_1111_2222').messages.map(m => m.id).join() === 'a'), 'messages come from the new place, not the old copy');
    ok(await p.evaluate(() => Array.isArray(convoByKey('dm_1111_2222').messages[0].reactions['👍']) && convoByKey('dm_1111_2222').messages[0].reactions['👍'][0] === 2222), 'reactions are lists in memory');
    await p.evaluate(() => { acceptedRequests['dm_1111_2222'] = true; return openChat(contacts.find(x => x.number === 2222)); }); await p.waitForTimeout(1200);
    ok((await S('chat_messages/' + DM + '/a/seen') || {})[1111] === true, 'opening a chat stores your own read mark');
    await p.evaluate(() => { document.getElementById('msg-input').value = 'first one'; return sendMsg(); }); await p.waitForTimeout(700);
    let all = await S('chat_messages/' + DM); const mine = Object.values(all).find(m => m.from === 1111);
    ok(mine && mine.ctext && !mine.text && mine.o === 'general|' + mine.time && !('seen' in mine) && !('pending' in mine), 'a sent message is stored on its own, encrypted', mine);
    ok(Object.keys((await S('conversations/' + DM)).messages).join() === 'old', 'the old copy on the chat is left alone');
    // A change by the other person at the same moment, before this device has heard of it.
    await save(async () => { stopConvoRealtime(); await fbdb.ref('chat_messages/dm_1111_2222/theirs').set({ id: 'theirs', from: 2222, time: Date.now(), text: 'from Bob', o: 'general|' + Date.now() }); await fbdb.ref('chat_messages/dm_1111_2222/a/reactions/👍/3333').set(true);
      const m = convoByKey('dm_1111_2222').messages.find(x => x.id === 'a'); m.reactions['👍'].push(1111); m.reactions['#️⃣'] = [1111]; await saveConvos(); });
    all = await S('chat_messages/' + DM);
    ok(all.theirs, 'a message that arrived meanwhile is not removed');
    ok(Object.keys(all.a.reactions['👍']).join() === '1111,2222,3333', 'reactions by three people are all kept', all.a.reactions);
    ok(Object.keys(all.a.reactions).some(k => k.startsWith('%23')), 'an emoji with a character the database refuses is stored safely', Object.keys(all.a.reactions));
    await save(async () => { await getConvos(); startConvoRealtime(); });
    ok(await p.evaluate(() => { const m = convoByKey('dm_1111_2222').messages.find(x => x.id === 'a'); return m.reactions['#️⃣'][0] === 1111 && convoByKey('dm_1111_2222').messages.some(x => x.id === 'theirs'); }), 'and comes back as it was');
    await save(async () => { const c = convoByKey('dm_1111_2222'); c.messages = c.messages.filter(m => m.from !== 1111); await saveConvos(); });
    all = await S('chat_messages/' + DM); ok(Object.keys(all).sort().join() === 'a,theirs', 'deleting removes only that message', Object.keys(all));
    await save(async () => { await fbdb.ref('chat_messages/dm_1111_2222/theirs').remove(); }); await p.waitForTimeout(400);
    ok(await p.evaluate(() => !convoByKey('dm_1111_2222').messages.some(m => m.id === 'theirs')), 'a message someone else deletes disappears here');
    await save(async () => { await fbdb.ref('chat_messages/dm_1111_2222/live').set({ id: 'live', from: 2222, time: Date.now(), text: 'live now', o: 'general|' + Date.now() }); }); await p.waitForTimeout(500);
    ok(/live now/.test(await p.textContent('#messages-wrap')), 'a new message shows by itself');
    // Edit.
    await save(async () => { const c = convoByKey('dm_1111_2222'); c.messages.push({ id: 'e1', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } }); await saveConvos(); c.messages.find(m => m.id === 'e1').edited = true; await saveConvos(); });
    ok((await S('chat_messages/' + DM + '/e1')).edited === true, 'an edit is stored');
    // Fast clock.
    await save(async () => { const c = convoByKey('dm_1111_2222'); c.messages.push({ id: 'fut', from: 1111, time: Date.now() + 9e6, seen: [], ctext: { ct: '1', iv: '2' } }); await saveConvos(); });
    ok((await S('chat_messages/' + DM + '/fut')).time <= Date.now() + 1000, 'a wrong clock does not put a message in the future');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
  async history(b) {
    const start = now - 2000 * 1000;
    const dm = { ...many(1000, 2222, start, {}, 'h') };
    const grp = { ...many(300, 3333, start, { channelId: 'general' }, 'g'), ...many(5, 3333, start - 9e6, { channelId: 'quiet' }, 'q') };
    const { p, errs } = await openApp(b, { seed: seed(dm, grp, { ['conversations/' + DM]: { key: DM, type: 'dm', participants: [1111, 2222], memberSet: { 1111: true, 2222: true }, pinnedByChannel: { _dm: 'h3' } } }) });
    const n = () => p.evaluate(() => convoByKey('dm_1111_2222').messages.length);
    ok(await n() === 50, 'only the newest 50 load at first', await n());
    ok(await p.evaluate(() => convoByKey('grp_one').messages.filter(m => m.channelId === 'quiet').length) === 5, 'a quiet channel keeps its messages beside a busy one');
    ok(await p.evaluate(() => convoByKey('grp_one').messages.length) === 55, 'and the busy one loads 50');
    await p.evaluate(() => { acceptedRequests['dm_1111_2222'] = true; return openChat(contacts.find(x => x.number === 2222)); }); await p.waitForTimeout(1200);
    ok(/h 3/.test(await p.textContent('#pinned-banner')), 'a pinned message older than what is loaded still shows');
    ok(await p.evaluate(() => convoByKey('dm_1111_2222').pinnedByChannel._dm) === 'h3', 'and stays pinned');
    await p.evaluate(() => { const w = document.getElementById('messages-wrap'); w.scrollTo({ top: 200, behavior: 'instant' }); });
    const seen = await p.evaluate(() => { const w = document.getElementById('messages-wrap'), t = w.getBoundingClientRect().top; const r = [...w.querySelectorAll('[data-msg-id]')].find(x => x.getBoundingClientRect().bottom > t); return { id: r.dataset.msgId, y: r.getBoundingClientRect().top }; });
    await p.waitForFunction(() => convoByKey('dm_1111_2222').messages.length >= 100, null, { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(300);
    ok(await n() >= 100, 'scrolling up loads more', await n());
    const y = await p.evaluate(id => document.querySelector('#messages-wrap [data-msg-id="' + id + '"]').getBoundingClientRect().top, seen.id);
    ok(Math.abs(y - seen.y) < 60, 'and what you were reading stays in place', { before: seen.y, after: y });
    // Saving after a partial load must not remove what was never loaded.
    await p.evaluate(async () => { const c = convoByKey('dm_1111_2222'); c.messages.push({ id: 'new1', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } }); await saveConvos(); });
    ok(await p.evaluate(() => Object.keys(__fake.get('chat_messages/dm_1111_2222')).length) === 1001, 'saving never removes a message that was not loaded');
    ok(await p.evaluate(async () => (await mtAllMessages(convoByKey('dm_1111_2222'))).length) === 1001, 'export and search see every message');
    const jump = await p.evaluate(async () => { await mtShow((await mtAllMessages(convoByKey('dm_1111_2222'))).find(m => m.id === 'h120')); return !!document.querySelector('#messages-wrap [data-msg-id="h120"]'); });
    ok(jump, 'jumping to an old message loads up to it');
    await p.evaluate(() => fbdb.ref('chat_messages/dm_1111_2222/h150').remove());
    await p.waitForFunction(() => !convoByKey('dm_1111_2222').messages.some(m => m.id === 'h150'), null, { timeout: 6000 }).catch(() => {});
    ok(!await p.evaluate(() => convoByKey('dm_1111_2222').messages.some(m => m.id === 'h150')), 'deleting an old one that is loaded reaches this device');
    ok(await p.evaluate(async () => { let hits = null; await runMessageSearch('h 7', ++_searchSeq); hits = document.getElementById('search-results').textContent; return /h 7/.test(hits); }), 'search finds messages that are not loaded');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
  async people(b) {
    const poll = { id: 'p', from: 2222, time: now - 3000, o: 'general|' + (now - 3000), channelId: 'general', cpoll: { cq: 'x', options: [{ ct: 'a' }, { ct: 'b' }], creator: 2222 }, votes: { o0: { 2222: true } } };
    const game = { id: 'g', from: 2222, time: now - 2000, o: 'general|' + (now - 2000), channelId: 'general', game: { type: 'trivia', id: 'g1', phase: 'play', hostId: 2222, players: [2222, 1111], scores: {}, roundIdx: 0 } };
    const { p, errs } = await openApp(b, { seed: seed({}, { p: poll, g: game }) });
    const S = path => p.evaluate(path => __fake.get(path), path);
    await p.evaluate(async () => { stopConvoRealtime(); await fbdb.ref('chat_messages/grp_one/p/votes/o1/3333').set(true); await fbdb.ref('chat_messages/grp_one/g/game/answered/3333').set(1);
      const c = convoByKey('grp_one'); c.messages.find(m => m.id === 'p').cpoll.options[1].votes.push(1111); c.messages.find(m => m.id === 'g').game.answered = { 1111: 2 }; await saveConvos(); });
    const v = await S('chat_messages/grp_one/p/votes');
    ok(v.o0[2222] && v.o1[1111] && v.o1[3333], 'votes from three people are all kept', v);
    const a = await S('chat_messages/grp_one/g/game/answered'); ok(a[1111] === 2 && a[3333] === 1, 'two players answering together both count', a);
    ok(!JSON.stringify((await S('chat_messages/grp_one/p')).cpoll).includes('votes'), 'votes are not kept inside the poll');
    await p.evaluate(async () => { const c = convoByKey('grp_one'); c.messages.find(m => m.id === 'p').cpoll.options[1].votes = []; await saveConvos(); });
    ok(!(await S('chat_messages/grp_one/p/votes')).o1[1111] && (await S('chat_messages/grp_one/p/votes')).o1[3333], 'taking your vote back leaves the others');
    // A line with no author, a new chat, and leaving.
    await p.evaluate(async () => { const c = convoByKey('grp_one'); c.messages.push({ id: 'sys', type: 'system', time: Date.now(), text: 'left' }); c.participants = c.participants.filter(n => n !== 1111); c.members = c.members.filter(n => n !== 1111); __fake.reset(); await saveConvos(); });
    ok((await S('chat_messages/grp_one/sys')).from === 1111, 'a system line records who caused it');
    const order = await p.evaluate(() => __fake.log.filter(x => /^(update|transaction)/.test(x.op)).map(x => x.path));
    ok(order.findIndex(x => x.startsWith('/chat_messages/grp_one')) < order.findIndex(x => x === '/conversations/grp_one'), 'leaving saves the line before you are out', order);
    await p.evaluate(async () => { __fake.reset(); const c = await getOrMakeConvo('dm_1111_3333', [1111, 3333]); c.messages.push({ id: 'n1', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } }); await saveConvos(); });
    ok(await S('chat_messages/dm_1111_3333/n1') && !(await S('conversations/dm_1111_3333')).messages, 'a new chat works and holds no messages itself');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
  async trouble(b) {
    const { p, errs } = await openApp(b, { seed: seed({ a: { id: 'a', from: 2222, time: now - 5000, text: 'hello', o: 'general|' + (now - 5000) }, sd: { id: 'sd', from: 2222, time: now - 4000, text: 'secret', o: 'general|' + (now - 4000) } }) });
    const S = path => p.evaluate(path => __fake.get(path), path);
    // One message is refused: the others still go, and it is not tried for ever.
    const r = await p.evaluate(async () => { __fake.denyWrite.push(/chat_messages\/dm_1111_2222\/bad$/); const c = convoByKey('dm_1111_2222');
      c.messages.push({ id: 'bad', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } }, { id: 'good', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } });
      let first = 'ok', second = 'ok'; try { await saveConvos(); } catch (e) { first = 'refused'; }
      c.messages.push({ id: 'good2', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } }); try { await saveConvos(); } catch (e) { second = 'refused'; } return { first, second }; });
    const all = await S('chat_messages/' + DM);
    ok(r.first === 'refused' && r.second === 'ok' && all.good && all.good2 && !all.bad, 'one refused message is reported once and holds nothing up', { r, ids: Object.keys(all) });
    // A refused delete comes back on screen instead of only looking deleted.
    const d = await p.evaluate(async () => { __fake.denyWrite.length = 0; __fake.denyWrite.push(/chat_messages\/dm_1111_2222\/a$/); const c = convoByKey('dm_1111_2222'); c.messages = c.messages.filter(m => m.id !== 'a'); let e = ''; try { await saveConvos(); } catch (x) { e = 'refused'; } __fake.denyWrite.length = 0; return { e, back: convoByKey('dm_1111_2222').messages.some(m => m.id === 'a') }; });
    ok(d.e === 'refused' && d.back, 'a refused delete is reported and the message is shown again', d);
    // The flag can't be read: go by the last visit.
    const mode = await p.evaluate(async () => { mtReset(); _featureFlagsLoaded = false; __fake.deny.push(/feature_flags/); await mtDecide(); return _mtMode; });
    ok(mode === true, 'if the setting cannot be read, the last known one is used');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
  async marked(b) { // flag off, but this chat's old copies are gone
    const s = seed({ a: { id: 'a', from: 2222, time: now - 5000, text: 'hello', o: 'general|' + (now - 5000) } }, {}, { 'admin_site/feature_flags': { msg_tree: false } });
    s['conversations/' + DM].msgTree = true; s['conversations/' + GRP].messages = { g: { id: 'g', from: 3333, time: now, text: 'old way' } };
    const { p } = await openApp(b, { seed: s });
    const r = await p.evaluate(async () => { const d = convoByKey('dm_1111_2222'), g = convoByKey('grp_one'); g.messages.push({ id: 'g2', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } }); d.messages.push({ id: 'd2', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } }); await saveConvos(); return { d: d.messages[0].id, g: g.messages[0].id }; });
    ok(r.d === 'a' && r.g === 'g', 'a chat marked as moved uses the new place even with the flag off', r);
    ok(await p.evaluate(() => !!__fake.get('chat_messages/dm_1111_2222/d2') && Object.values(__fake.get('conversations/grp_one/messages')).length === 2 && !__fake.get('chat_messages/grp_one')), 'and one that is not marked works as before');
  },
  async tools(b) { // the admin cleanup, and somebody still on the old version
    const s = seed({ a: { id: 'a', from: 2222, time: now - 5000, text: 'hello', o: 'general|' + (now - 5000) } });
    const { p, errs } = await openApp(b, { seed: s });
    const old = await p.evaluate(async () => {
      await fbdb.ref('conversations/dm_1111_2222/messages/oldtab').set({ id: 'oldtab', from: 2222, time: Date.now(), text: 'from an old tab' });
      const c = convoByKey('dm_1111_2222'); c.messages.push({ id: 'new1', from: 1111, time: Date.now(), seen: [], ctext: { ct: '1', iv: '2' } }); c.pinnedMsg = 'a'; await saveConvos();
      return { kept: !!__fake.get('conversations/dm_1111_2222/messages/oldtab'), sent: !!__fake.get('chat_messages/dm_1111_2222/new1') }; });
    ok(old.kept && old.sent, 'what an old tab wrote is left in place for the next copy', old);
    const r = await p.evaluate(async () => {
      await fbdb.ref('conversations/dm_1111_2222').update({ members: null, messages: null, participants: [1111, 2222] });
      window.requireAdmin = () => true; window.confirm = () => true; await adminCleanFirebase();
      return { chat: !!__fake.get('conversations/dm_1111_2222'), msg: !!__fake.get('chat_messages/dm_1111_2222/a') }; });
    ok(r.chat && r.msg, 'the admin cleanup does not take a moved chat for an empty one', r);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  },
};
(async () => {
  const b = await engine.launch();
  // Two at a time: six pages opening at once time out on a slow computer.
  const todo = Object.entries(tests);
  const next = async () => { for (let x; (x = todo.shift());) { try { await x[1](b); } catch (e) { ok(false, x[0] + ' stopped: ' + e.message.split('\n')[0]); } } };
  await Promise.all([next(), next()]);
  await b.close(); process.exit(failed ? 1 : 0);
})();
