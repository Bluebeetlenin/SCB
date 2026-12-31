// Nothing is sent without an encryption key: it waits, says why, and what was typed stays.
// Looks at what is stored, not only at the screen.
// Run: node scripts/local-test/always-encrypt.test.js
const pw = require('playwright'); const { openApp } = require('./app-helper');
const browser = process.argv.find(a => ['firefox', 'webkit'].includes(a)) || 'chromium';
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const now = Date.now();
const user = (number, name, more) => ({ number, name, lastSeen: now, ...more });
const group = (key, name, more) => ({ key, type: 'group', name, participants: [1111, 2222, 3333], members: [1111, 2222, 3333], memberSet: { 1111: true, 2222: true, 3333: true }, admins: [2222],
  messages: { a: { id: 'a', from: 2222, time: now - 9000, text: 'old message' } }, ...more });

(async () => {
  const b = await pw[browser].launch();

  // -- everything a person can send, in a chat with a key
  {
    const { p, errs } = await openApp(b, { context: browser === 'webkit' ? { serviceWorkers: 'block' } : {} });
    const r = await p.evaluate(async () => {
      const SECRET = 'zebra', out = {};
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const dm = () => convosCache.find(c => c.key === 'dm_1111_2222');
      await openChat(contacts.find(c => c.key === 'dm_1111_2222')); await wait(300);
      const box = document.getElementById('msg-input');
      box.value = SECRET + ' text'; await sendMsg();
      const first = dm().messages.at(-1);
      replyingTo = { id: first.id, from: 1111, name: 'Alice', snippet: SECRET + ' quote' };
      box.value = SECRET + ' reply'; await sendMsg();
      await sendMsg('https://media.example/' + SECRET + '.gif');
      editingMsgId = first.id; box.value = SECRET + ' edited'; await saveEditMsg();
      openThread(first); document.getElementById('thread-reply-input').value = SECRET + ' thread'; await sendThreadReply(); closeThreadPanel();
      await _sendSelfDestruct(SECRET + ' once');
      await _cwPostMessage({ key: 'dm_1111_2222', number: 2222 }, SECRET + ' invite');
      await _postLiveMessage(activeConvo, 'video', 'VC-' + SECRET, 'x1');
      await sendFileMsg({ name: SECRET + '.txt', url: 'https://res.cloudinary.com/x/' + SECRET, type: 'text/plain', size: 3 });
      forwardMsgs = [first]; await forwardToTarget(contacts.find(c => c.key === 'grp_one'));
      await openChat(contacts.find(c => c.key === 'grp_one')); await wait(300);
      openPollModal(SECRET + ' poll'); document.querySelectorAll('.poll-opt').forEach((o, i) => { o.value = SECRET + i; }); await submitPoll();
      openEventModal(); document.getElementById('event-title').value = SECRET + ' event'; document.getElementById('event-place').value = SECRET + ' place';
      const at = new Date(Date.now() + 864e5); document.getElementById('event-when').value = new Date(at - at.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
      await submitEvent();
      await cloudySetReminder('in 10 minutes', SECRET + ' reminder');
      const g = () => convosCache.find(c => c.key === 'grp_one');
      out.reminder = JSON.stringify(g().reminders);
      g().reminders[0].next = Date.now() - 1; await checkReminders(); await wait(100);
      // An automatic reply to an encrypted message with a keyword
      me.bizProfile = { enabled: true, botEnabled: true, botRules: [{ keyword: 'price', reply: SECRET + ' costs 5' }] };
      const c = dm(); c.messages.push({ id: 'ask', from: 2222, time: Date.now() + 1, seen: [], ctext: await sealForChat(c, 'What is the PRICE?') });
      await maybeRunBizBot(c); await wait(1800); await saveConvos();
      const raw = (await fbdb.ref('conversations').get()).val();
      out.stored = JSON.stringify(raw);
      const texts = []; for (const k of ['dm_1111_2222', 'grp_one']) { const cc = convosCache.find(x => x.key === k); Object.keys(_decCache).forEach(i => delete _decCache[i]); await decryptConvoMessages(cc); cc.messages.forEach(m => { const d = _decCache[m.id]; texts.push(msgText(m), msgGifUrl(m), JSON.stringify(d || {})); }); }
      out.read = texts.join('\n');
      const weak = []; for (const cc of Object.values(raw)) for (const m of Object.values(cc.messages || {})) if (!['m1', 'm2', 'g1', 'r1'].includes(m.id)) for (const k of ['text', 'gif', 'file', 'poll', 'evt']) if (m[k]) weak.push(m.id + '.' + k);
      out.weak = weak; out.seen = dec(enc(SECRET)) === SECRET && enc(SECRET);
      return out;
    });
    ok(!/zebra/.test(r.stored), 'nothing sent can be read in the database');
    ok(!r.weak.length, 'nothing is stored under the public key: ' + r.weak.join(', '));
    ok(!/zebra/.test(r.reminder) && /ctext/.test(r.reminder), 'a waiting reminder is encrypted too');
    for (const t of ['edited', 'reply', 'quote', '.gif', 'thread', 'poll', 'once', 'invite', '.txt', 'event', 'reminder', 'costs 5']) ok(new RegExp('zebra[^\\n]{0,3}' + t.replace('.', '\\.')).test(r.read), 'the chat can still read it: ' + t);
    ok(/Started a video call/.test(r.read), 'the call card keeps its label');
    ok(!errs.length, 'no page errors: ' + errs.join(' | '));
    await p.context().close();
  }

  // -- a contact who has never signed in
  {
    const { p, errs } = await openApp(b, { seed: { 'users/2222': user(2222, 'Bob Builder', { pubkey: null }) } });
    const r = await p.evaluate(async () => {
      const out = {}, toasts = []; const real = showToast; showToast = (a, t) => { toasts.push(a + ': ' + t); return real(a, t); };
      const count = async () => Object.keys((await fbdb.ref('conversations/dm_1111_2222/messages').get()).val()).length;
      await openChat(contacts.find(c => c.key === 'dm_1111_2222'));
      const box = document.getElementById('msg-input'), before = await count();
      box.value = 'keep me'; await sendMsg();
      out.box = box.value; out.toast = toasts.join(' | ');
      await sendMsg('https://media.example/a.gif');
      openThread(convosCache.find(c => c.key === 'dm_1111_2222').messages[0]);
      const t = document.getElementById('thread-reply-input'); t.value = 'thread text'; await sendThreadReply(); out.thread = t.value; closeThreadPanel();
      pendingPollConvoKey = 'dm_1111_2222'; openModal('poll-modal'); document.getElementById('poll-question').value = 'q?'; document.getElementById('poll-options-wrap').innerHTML = '<input class="poll-opt" value="a"><input class="poll-opt" value="b">';
      await submitPoll(); out.poll = document.getElementById('poll-error').textContent; out.pollOpen = document.getElementById('poll-modal').classList.contains('visible'); closeModal('poll-modal');
      let uploads = 0; const X = window.XMLHttpRequest; window.XMLHttpRequest = function () { uploads++; return new X(); };
      await uploadAndSendFile(new File(['abc'], 'a.txt')); window.XMLHttpRequest = X; out.uploads = uploads;
      out.added = await count() - before;
      // Bob signs in for the first time
      const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
      await fbdb.ref('users/2222/pubkey').set(JSON.stringify(await crypto.subtle.exportKey('jwk', kp.publicKey)));
      box.value = 'keep me'; await sendMsg(); out.after = await count() - before; out.boxAfter = box.value;
      return out;
    });
    ok(r.box === 'keep me', 'the text stays in the box: ' + r.box);
    ok(/Bob Builder needs to sign in once/.test(r.toast), 'it says why: ' + r.toast.slice(0, 120));
    ok(r.thread === 'thread text' && r.pollOpen && /Bob Builder/.test(r.poll), 'a thread reply and a poll are kept too');
    ok(r.uploads === 0, 'a file is not uploaded'); ok(r.added === 0, 'nothing was stored');
    ok(r.after === 1 && r.boxAfter === '', 'it works as soon as the contact has a key, without a reload');
    ok(!errs.length, 'no page errors: ' + errs.join(' | '));
    await p.context().close();
  }

  // -- groups
  {
    const { p, errs } = await openApp(b, { seed: { 'conversations/grp_none': group('grp_none', 'No key'), 'conversations/grp_other': group('grp_other', 'Key elsewhere', { wrappedKeys: { 2222: { by: 2222, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAA' } } }) } });
    const r = await p.evaluate(async () => {
      const out = {}, toasts = []; const real = showToast; showToast = (a, t) => { toasts.push(t); return real(a, t); };
      const wait = ms => new Promise(r => setTimeout(r, ms)), box = document.getElementById('msg-input');
      const rec = async k => (await fbdb.ref('conversations/' + k).get()).val();
      const at = k => convosCache.find(c => c.key === k);
      await openChat(contacts.find(c => c.key === 'grp_none')); await wait(900);
      out.made = Object.keys((await rec('grp_none')).wrappedKeys || {}).join();
      box.value = 'hello group'; await sendMsg(); out.sent = Object.values((await rec('grp_none')).messages).some(m => m.ctext);
      // Two people make the first key at once: ours arrives second and must give way.
      const theirs = { 2222: { by: 2222, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAA' } };
      await fbdb.ref('conversations/grp_none/wrappedKeys').set(theirs);
      const c2 = { key: 'grp_none', type: 'group', members: [1111, 2222, 3333] }; delete _groupAesCache.grp_none;
      out.second = await _startGroupKey(c2, [1111, 2222, 3333]).then(() => 'made a rival key', e => e.message);
      out.kept = JSON.stringify((await rec('grp_none')).wrappedKeys) === JSON.stringify(theirs);

      toasts.length = 0; await openChat(contacts.find(c => c.key === 'grp_other')); await wait(700);
      box.value = 'waiting'; await sendMsg(); out.waitBox = box.value; out.waitWhy = toasts.join(' | '); box.value = '';
      out.asked = !!((await rec('grp_other')).keyWanted || {})[1111];
      out.quiet = !Object.values((await rec('grp_other')).messages).some(m => m.from === 1111);

      // We hold a key; Carol has no copy, and Bob asked for a new one. A stranger's request is ignored.
      const g = at('grp_one'), full = await makeGroupKeyBundle([1111]);
      g.wrappedKeys = { 1111: full.wrapped[1111], 2222: { by: 2222, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAA' } }; g.keyWanted = { 2222: 5, 4444: 5 }; delete _groupAesCache.grp_one; await saveConvos();
      await openChat(contacts.find(c => c.key === 'grp_one')); await wait(900);
      const saved = await rec('grp_one'); out.shared = Object.keys(saved.wrappedKeys).join(); out.fresh = saved.wrappedKeys[2222].by === 1111; out.left = Object.keys(saved.keyWanted || {}).join();
      // An admin nobody answered for a day starts a new key
      const o = at('grp_other'); o.admins = [1111]; o.keyWanted = { 1111: Date.now() - 25 * 36e5 }; await saveConvos();
      const k = await needChatKey(at('grp_other')).catch(e => e.message); out.rotated = typeof k !== 'string' && Object.keys((await rec('grp_other')).wrappedKeys).join(); out.past = ((await rec('grp_other')).pastKeys || []).length;
      return out;
    });
    ok(r.made === '1111,2222,3333' && r.sent, 'a group without a key gets one when it is opened: ' + r.made);
    ok(r.kept && /doesn't have this group's key/.test(r.second), 'the first key wins when two people make one: ' + r.second);
    ok(r.waitBox === 'waiting' && /another member opens the group/.test(r.waitWhy) && r.quiet, 'without the group key the message waits: ' + r.waitWhy.slice(0, 110));
    ok(r.asked, 'and the device asks for the key');
    ok(r.shared === '1111,2222,3333' && r.fresh, 'a member who has the key passes it on: ' + r.shared);
    ok(r.left === '4444', 'only members get it');
    ok(r.rotated === '1111,2222,3333' && r.past === 1, 'after a day an admin can start a new key, and the old one is kept');
    ok(!errs.length, 'no page errors: ' + errs.join(' | '));
    await p.context().close();
  }

  // -- the key arrives while the group is open
  {
    const { p, errs } = await openApp(b);
    const r = await p.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), both = ['encrypt', 'decrypt'], aes = { name: 'AES-GCM', length: 256 };
      const bob = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
      await fbdb.ref('users/2222/pubkey').set(JSON.stringify(await crypto.subtle.exportKey('jwk', bob.publicKey))); await getUsers(); delete _dmAesCache[2222];
      const groupKey = await crypto.subtle.generateKey(aes, true, both), mine = await ensureE2EKeypair();
      const copy = await aesEnc(await crypto.subtle.deriveKey({ name: 'ECDH', public: mine.publicKey }, bob.privateKey, aes, true, both), _b64(await _exportRawAesKey(groupKey))); copy.by = 2222;
      await fbdb.ref('conversations/grp_one/wrappedKeys').set({ 2222: { by: 2222, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAA' } });
      await fbdb.ref('conversations/grp_one/messages/z1').set({ id: 'z1', from: 2222, time: Date.now(), ctext: await aesEnc(groupKey, 'hello from Bob') });
      delete _groupAesCache.grp_one; await getConvos(); await openChat(contacts.find(c => c.key === 'grp_one')); await wait(1500);
      const shown = () => document.getElementById('messages-wrap').innerText.includes('hello from Bob'), before = shown();
      await fbdb.ref('conversations/grp_one/wrappedKeys/1111').set(copy);
      const start = Date.now(); while (!shown() && Date.now() - start < 30000) await wait(200);
      return { before, after: shown(), ms: Date.now() - start };
    });
    ok(!r.before && r.after, 'earlier messages appear by themselves when the key arrives (' + r.ms + ' ms)');
    ok(!errs.length, 'no page errors: ' + errs.join(' | '));
    await p.context().close();
  }

  // -- this device can't read its own key
  {
    const { p } = await openApp(b);
    const r = await p.evaluate(async () => {
      const toasts = []; const real = showToast; showToast = (a, t) => { toasts.push(t); return real(a, t); };
      await openChat(contacts.find(c => c.key === 'dm_1111_2222'));
      ensureE2EKeypair = async () => null; _myKeyPair = null; delete _dmAesCache[2222];
      const box = document.getElementById('msg-input'); box.value = 'mine'; await sendMsg();
      return { box: box.value, why: toasts.join(' | ') };
    });
    ok(r.box === 'mine' && /sign out and in again/.test(r.why), 'an unreadable key backup holds messages back: ' + r.why.slice(0, 110));
  }

  // -- a file goes to the chat it was picked in
  {
    const { p } = await openApp(b);
    const r = await p.evaluate(async () => {
      await openChat(contacts.find(c => c.key === 'dm_1111_2222'));
      let done; _uploadPiece = () => new Promise(r => { done = r; });
      const job = uploadAndSendFile(new File(['abc'], 'a.txt'));
      for (let i = 0; i < 50 && !done; i++) await new Promise(r => setTimeout(r, 50));
      await openChat(contacts.find(c => c.key === 'grp_one')); done('https://res.cloudinary.com/x/f'); await job;
      const has = async k => Object.values((await fbdb.ref('conversations/' + k + '/messages').get()).val()).some(m => m.cfile);
      return { dm: await has('dm_1111_2222'), grp: await has('grp_one') };
    });
    ok(r.dm && !r.grp, 'switching chats during an upload does not redirect the file');
  }
  await b.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
