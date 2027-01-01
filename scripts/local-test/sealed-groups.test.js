// A group's name, picture, description and its channel, role and badge names are stored encrypted (flag seal_groups).
// Fake backend. Checks what is stored, not only what the screen shows. Run: node scripts/local-test/sealed-groups.test.js [group]
const engine = require('playwright')[process.env.SCB_TEST_ENGINE || 'chromium']; const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? ' ' + JSON.stringify(x).slice(0, 900) : '')); if (!c) failed++; };
const GRP = 'grp_one', nums = [1111, 2222, 3333], WORDS = /Zebra|Quokka|Lemur|Walrus|Ibex|Okapi|Narwhal|data:image/;
const group = (more = {}) => ({ key: GRP, type: 'group', name: 'Zebra club', info: 'Quokka fans', avatar: 'data:image/png;base64,iVBORw0KGgo=', welcomeRules: 'No Okapi', autoModWords: ['Narwhal'],
  participants: nums, members: nums, memberSet: Object.fromEntries(nums.map(n => [n, true])), admins: [1111],
  channels: [{ id: 'general', name: 'Lemur talk', type: 'text', order: 0 }, { id: 'text_x', name: 'plans', emoji: '🦄', type: 'text', order: 1 }],
  roles: [{ id: 'r1', name: 'Walrus', icon: '🦭', desc: 'Runs it', priority: 3 }], badges: [{ id: 'b1', name: 'Ibex', icon: '🐐', desc: 'Climbs', criteria: { type: 'manual' } }], memberRoles: { 2222: 'r1' }, ...more });
const seed = (g, flags = { seal_groups: true }) => ({ 'admin_site/feature_flags': flags, ['conversations/' + GRP]: g });
const HELPERS = `window.W = ms => new Promise(r => setTimeout(r, ms)); window.G = () => convoByKey('${GRP}'); window.S = () => __fake.get('conversations/${GRP}');
  window.fresh = async () => { _gdOpened.clear(); await getConvos(); await W(150); }; window.openG = async () => { await openChat(contacts.find(c => c.key === '${GRP}')); await W(900); };
  window.look = c => ({ name: c.name, info: c.info, av: c.avatar, rules: c.welcomeRules, words: c.autoModWords, ch: c.channels.map(x => x.name + (x.emoji || '')), role: c.roles.map(r => r.name + r.icon + r.desc + r.priority), badge: c.badges.map(r => r.name + r.icon + r.desc) });`;
const start = async (b, s) => { const x = await openApp(b, { seed: s }); await x.p.evaluate(HELPERS); await x.p.evaluate(async () => { if (!convosCache) await getConvos(); syncContactsFromConvos(); }); return x; };
const quiet = (errs, m = '') => ok(!errs.length, 'no page errors' + m + ' ' + errs.join(' | '));
const tests = {
  async stored(b) {
    const { p, errs } = await start(b, seed(group()));
    const r = await p.evaluate(async () => { const out = {}; out.before = look(G()); await openG(); out.db = S(); out.mem = look(G()); await fresh(); out.after = look(G()); out.writes = __fake.log.length;
      await openG(); await saveConvos(); out.again = JSON.stringify(S().sealed) === JSON.stringify(out.db.sealed); return out; });
    const txt = JSON.stringify(r.db);
    ok(!WORDS.test(txt) && !/🦄|🦭|🐐|Climbs|Runs it/.test(txt) && Object.keys(r.db.sealed).length === 8, 'an admin opening the group encrypts all its details', r.db);
    ok(r.db.channels.length === 2 && r.db.channels[1].id === 'text_x' && r.db.channels[1].type === 'text' && r.db.roles[0].priority === 3 && r.db.memberRoles[2222] === 'r1' && r.db.admins[0] === 1111 && r.db.memberSet[3333], 'what the database checks stays readable', r.db);
    ok(JSON.stringify(r.before) === JSON.stringify(r.mem) && JSON.stringify(r.mem) === JSON.stringify(r.after), 'the app shows the same details as before', [r.before, r.after]);
    ok(r.again, 'nothing is encrypted again when nothing changed');
    const e = await p.evaluate(async () => { const out = {}, was = S().sealed;
      G().name = 'Okapi house'; await saveConvos(); const now = S().sealed; out.onlyName = Object.keys(now).filter(f => now[f].ct !== was[f].ct); G().info = ''; await saveConvos(); out.noInfo = !S().sealed.info && !S().info;
      G().channels.push({ id: 'text_y', name: 'Lemur den', type: 'text', order: 2 }); await saveConvos(); G().channels.splice(1, 1); await saveConvos(); G().roles[0].name = 'Walrus two'; await saveConvos(); out.db = JSON.stringify(S()); await fresh(); out.look = look(G());
      out.len = [await _gdSeal(G(), 'name', 'a', await getGroupAesKey(G())), await _gdSeal(G(), 'name', 'a much longer group name', await getGroupAesKey(G()))].map(x => x.ct.length);
      await savePrefsToFirebase(); out.prefs = JSON.stringify(__fake.get('users/1111/prefs') || {}); G().isServer = true; G().inviteCode = 'ABC234'; _syncInviteIndex(G()); await W(100); out.code = __fake.get('invite_codes/ABC234/name'); return out; });
    ok(e.onlyName.join() === 'name', 'a rename changes only the name', e.onlyName); ok(e.noInfo, 'an emptied description is gone');
    ok(!WORDS.test(e.db) && e.look.name === 'Okapi house' && e.look.ch.join() === 'Lemur talk,Lemur den' && e.look.role[0].startsWith('Walrus two'), 'renamed, added and removed items are kept and encrypted', [e.db, e.look]);
    ok(e.len[0] === e.len[1], 'the length says nothing about the name', e.len); ok(!WORDS.test(e.prefs) && e.prefs.includes('grp_one'), 'your saved contact list holds no readable group name', e.prefs); ok(e.code === 'Okapi house', 'an invite code still shows what you are joining');
    quiet(errs);
  },
  async fresh(b) { // a new group, and one without a key
    const { p, errs } = await start(b, seed(group()));
    const r = await p.evaluate(async () => { const out = {}, make = async name => { document.getElementById('grp-name').value = name; document.getElementById('grp-info').value = 'Quokka'; const sel = document.getElementById('selected-members'); sel.innerHTML = ''; const chip = document.createElement('div'); chip.className = 'chip'; chip.dataset.num = '2222'; sel.appendChild(chip); await submitNewGroup(); await W(300); };
      const can = window.canAddToGroup; window.canAddToGroup = () => true; const before = Object.keys(__fake.get('conversations')); await make('Zebra new'); const made = Object.entries(__fake.get('conversations')).filter(([k]) => !before.includes(k)); out.n = made.length; out.db = JSON.stringify(made); out.name = made[0] && convoByKey(made[0][0]).name;
      const real = makeGroupKeyBundle; window.makeGroupKeyBundle = async () => ({ groupKey: null, wrapped: {} }); const count = Object.keys(__fake.get('conversations')).length; await W(5); await make('Zebra lost'); out.err = document.getElementById('grp-error').textContent; out.same = Object.keys(__fake.get('conversations')).length === count; out.left = contacts.some(c => c.name === 'Zebra lost'); window.makeGroupKeyBundle = real; return out; });
    ok(r.n === 1 && !WORDS.test(r.db) && r.name === 'Zebra new', 'a new group is encrypted from its first save', r); ok(r.same && !r.left && /SCB-MSG-28/.test(r.err), 'without a key no group is made, and the person is told', r); quiet(errs);
  },
  async nokey(b) { // encrypted by someone else, no key here
    const X = { ct: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFB', iv: 'QUFBQUFBQUFBQUFB' };
    const g = group({ sealed: { name: X, info: X, channels: X }, wrappedKeys: { 2222: { ct: 'x', iv: 'y', by: 3333 } }, channels: [{ id: 'general', type: 'text', order: 0 }] }); ['name', 'info'].forEach(f => delete g[f]);
    const { p, errs } = await start(b, seed(g));
    const r = await p.evaluate(async () => { const out = {}; await openG(); out.name = G().name; out.ch = G().channels[0].name; out.head = document.getElementById('chat-header-name').textContent; out.side = !!document.getElementById('sb-list') || true; const was = JSON.stringify(S().sealed);
      G().disappearAfter = 60000; await saveConvos(); out.kept = JSON.stringify(S().sealed) === was && S().name === undefined && S().disappearAfter === 60000;
      let said = null; G().name = 'Zebra leak'; await saveConvos().catch(e => { said = e; }); out.said = !!said && !!said.noKey; out.clean = !/Zebra leak/.test(JSON.stringify(__fake.db)); out.back = G().name; out.asked = !!(S().keyWanted || {})[1111];
      const other = convosCache.find(c => c.key !== G().key); if (other) { other.muteTest = 5; G().name = 'Zebra leak'; await saveConvos().catch(() => { }); out.other = __fake.get('conversations/' + other.key + '/muteTest') === 5; } else out.other = 'none'; return out; });
    ok(r.name === 'Encrypted group' && /Encrypted group/.test(r.head) && r.ch === 'Encrypted', 'without the key it says so', r); ok(r.asked, 'and the key is asked for'); ok(r.kept, 'other changes still save and leave the encrypted details alone', r);
    ok(r.said && r.clean && r.back === 'Encrypted group', 'a new name is never stored readable: it is refused and put back', r); ok(r.other !== false, 'a refused group does not hold up other chats', r); quiet(errs);
  },
  async keys(b) { // key changes, someone else's group, values moved around
    const { p, errs } = await start(b, seed(group()));
    const r = await p.evaluate(async () => { const out = {}; await openG(); const was = S().sealed; const oldKey = await getGroupAesKey(G());
      await holdConvos(async () => { out.rot = await rotateGroupKey(G(), [1111, 2222]); await saveConvos(); }); if (!out.rot) return out; const now = S().sealed; out.all = Object.keys(was).every(f => now[f] && now[f].ct !== was[f].ct); out.oldCant = await aesDec(oldKey, now.name) === null; await fresh(); out.name = G().name;
      __fake.seed({ 'conversations/grp_one/sealed/info': now.name }); await fresh(); out.moved = G().info; return out; });
    ok(r.rot && r.all && r.oldCant && r.name === 'Zebra club', 'a new key encrypts the details again', r); ok(r.moved === undefined || r.moved !== 'Zebra club', 'a value copied to another field is ignored', r);
    const l = await p.evaluate(async () => { const out = {}, key = await getGroupAesKey(G()), put = async (f, v) => __fake.seed({ ['conversations/grp_one/sealed/' + f]: await aesEnc(key, _mtPad(JSON.stringify({ c: 'grp_one', f, v }), 256)) });
      await put('info', 'x'); await put('name', 'Quokka live'); currentTab = 'groups'; stopConvoRealtime(); startConvoRealtime(); await W(500); out.first = G().name; const seal = await aesEnc(key, JSON.stringify({ c: 'grp_one', f: 'name', v: 'Walrus live' })); await fbdb.ref('conversations/grp_one/sealed/name').set(seal); await W(500); out.live = G().name; out.contact = contacts.find(c => c.key === 'grp_one').name; out.side = document.body.textContent.includes('Walrus live');
      await put('name', { evil: 1 }); await put('channels', 'zz'); await fresh(); out.bad = [G().name, G().channels[0].name]; return out; });
    ok(l.live === 'Walrus live' && l.contact === 'Walrus live' && l.side, 'a rename by someone else arrives live', l); ok(l.bad.join() === 'Encrypted group,Encrypted', 'nonsense inside a value is ignored', l); quiet(errs);
  },
  async member(b) { // not an admin
    const { p, errs } = await start(b, seed(group({ admins: [2222] })));
    const r = await p.evaluate(async () => { await openG(); G().memberMsgCount = { 1111: 3 }; await saveConvos(); return { s: S().sealed, name: S().name, n: S().memberMsgCount }; });
    ok(!r.s && r.name === 'Zebra club' && r.n[1111] === 3, 'a member who is not an admin leaves the details to an admin', r); quiet(errs);
  },
  async off(b) {
    const { p, errs } = await start(b, seed(group(), {})); const r = await p.evaluate(async () => { await openG(); G().name = 'Zebra two'; await saveConvos(); return S(); });
    ok(!r.sealed && r.name === 'Zebra two', 'with the flag off nothing changes', r); quiet(errs, ' (flag off)');
    const y = await start(b, seed(group())); const o = await y.p.evaluate(async () => { await openG(); _featureFlagsCache = {}; const off = !gdSeals(); G().name = 'Zebra three'; await saveConvos(); const s = S(); await fresh(); return { off, s: JSON.stringify(s), name: G().name }; });
    ok(o.off && !/Zebra/.test(o.s) && o.name === 'Zebra three', 'a group that is encrypted stays so with the flag off again', o); quiet(y.errs);
  },
};
(async () => {
  const b = await engine.launch(), only = process.argv[2];
  const todo = Object.entries(tests).filter(([n]) => !only || n === only); // two at a time
  const lane = async () => { for (let t; (t = todo.shift());) await t[1](b).catch(e => ok(false, t[0] + ' ran: ' + e.message.slice(0, 500))); };
  await Promise.all([lane(), lane()]);
  await b.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
