// One chat whose messages can't be loaded must not hide the others or lose what someone typed. Fake backend.
const engine = require('playwright')[process.env.SCB_TEST_ENGINE || 'chromium']; const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) failed++; };
const DM = 'dm_1111_2222', GRP = 'grp_one', now = Date.now();
const msg = (id, from, time) => ({ id, from, time, text: 'text ' + id, o: 'general|' + time });
const seed = { 'admin_site/feature_flags': { msg_tree: true },
  ['conversations/' + DM]: { key: DM, type: 'dm', participants: [1111, 2222], memberSet: { 1111: true, 2222: true } },
  ['conversations/' + GRP]: { key: GRP, type: 'group', name: 'Friday crew', participants: [1111, 2222, 3333], members: [1111, 2222, 3333], memberSet: { 1111: true, 2222: true, 3333: true }, admins: [1111] },
  ['chat_messages/' + DM]: { a: msg('a', 2222, now - 9000) }, ['chat_messages/' + GRP]: { g: msg('g', 3333, now - 8000) } };
// A fresh start in which reads matching `bad` fail.
const restart = (p, bad, message) => p.evaluate(async ([bad, message]) => {
  stopConvoRealtime(); mtReset(); convosCache = null;
  window.__real = window.__real || _fbReadWithFallback; window.__bad = bad && new RegExp(bad);
  window._fbReadWithFallback = (path, l, q) => window.__bad && window.__bad.test(path) ? Promise.reject(new Error(message)) : window.__real(path, l, q);
  let err = null; try { await getConvos(); } catch (e) { err = e.message; }
  return { err, chats: Object.fromEntries((convosCache || []).map(c => [c.key, (c.messages || []).length])) };
}, [bad, message]);
const screen = p => p.evaluate(() => document.getElementById('messages-wrap').innerText);
(async () => {
  const b = await engine.launch();
  const { p, errs } = await openApp(b, { seed });
  await p.evaluate(() => { acceptedRequests['dm_1111_2222'] = true; window.__toasts = []; const t = showToast; window.showToast = (a, m) => { __toasts.push(a + ' ' + m); return t(a, m); }; });

  let r = await restart(p, 'chat_messages/grp', 'Loading messages timed out');
  ok(!r.err && r.chats[DM] === 1 && r.chats[GRP] === 0, 'one chat that fails leaves the others alone', r);
  await p.evaluate(() => openChat(contacts.find(x => x.number === 2222))); await p.waitForTimeout(500);
  await p.evaluate(() => { document.getElementById('msg-input').value = 'still works'; return sendMsg(); }); await p.waitForTimeout(700);
  ok(await p.evaluate(() => Object.values(__fake.get('chat_messages/dm_1111_2222')).some(m => m.from === 1111)), 'sending in another chat works');
  ok(!await p.evaluate(() => __toasts.some(t => /SCB-MSG-18|SCB-MSG-01/.test(t))), 'without an error', await p.evaluate(() => __toasts));
  await p.evaluate(() => openChat(contacts.find(x => x.key === 'grp_one'))); await p.waitForTimeout(500);
  ok(/haven't loaded/.test(await screen(p)) && !/No messages yet/.test(await screen(p)), 'the failed chat says so instead of looking empty', await screen(p));
  await p.evaluate(async () => { window.__bad = null; await getConvos(); }); await p.waitForTimeout(600);
  ok(/text g/.test(await screen(p)), 'and its messages appear on the next refresh', await screen(p));
  ok(await p.evaluate(() => !!__fake.get('chat_messages/grp_one/g')), 'nothing was removed from the server');

  r = await restart(p, 'chat_messages', 'PERMISSION_DENIED: Permission denied'); await p.waitForTimeout(400);
  ok(!r.err && DM in r.chats && GRP in r.chats, 'refused reads keep the chats in the list', r);
  ok(await p.evaluate(() => mtMissing(convoByKey('grp_one'))), 'and count as not loaded');
  await p.evaluate(async () => { window.__bad = null; await getConvos(); });
  ok(await p.evaluate(() => !mtMissing(convoByKey('grp_one')) && convoByKey('grp_one').messages.length === 1), 'until they are allowed again');
  await p.evaluate(async () => { stopConvoRealtime(); window.__bad = /chat_messages/; _mtChats.forEach(s => s.ranges.forEach(x => { x.live = false; })); await getConvos(); });
  ok(await p.evaluate(() => convoByKey('grp_one').messages.length === 1), 'messages already on screen stay when a later refresh fails');

  // The chat list itself can't be read: nothing to send into, but the text is kept.
  await p.evaluate(async () => { window.__bad = null; await openChat(contacts.find(x => x.number === 2222)); window.__bad = /conversations|user_convos/; convosCache = null; document.getElementById('msg-input').value = 'keep this'; await sendMsg(); });
  ok(await p.evaluate(() => document.getElementById('msg-input').value) === 'keep this', 'text that could not be sent goes back in the box');
  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
