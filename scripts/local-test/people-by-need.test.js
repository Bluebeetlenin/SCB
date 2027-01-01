// Accounts are loaded one at a time, as they are needed (flag people_by_need). The fake backend answers for single accounts only,
// so a screen that asks for all of them fails here. Run: node scripts/local-test/people-by-need.test.js [group]
const engine = require('playwright')[process.env.SCB_TEST_ENGINE || 'chromium']; const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? ' ' + JSON.stringify(x).slice(0, 800) : '')); if (!c) failed++; };
const shut = p => p.addInitScript(() => { let f; Object.defineProperty(window, '__fake', { configurable: true, get: () => f, set: v => { f = v; v.deny.push(/^\/users$/); } }); });
const u = (number, more = {}) => ({ number, name: 'User ' + number, lastSeen: Date.now(), ...more });
const crowd = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['users/' + (7000 + i), u(7000 + i)]));
const seed = (more = {}, flags = { people_by_need: true }) => ({ 'admin_site/feature_flags': flags, ...crowd, 'users/5555': u(5555, { name: 'Dora' }), 'users/6666': u(6666, { banned: true }), ...more });
const open = async (b, s, o = {}) => { const x = await openApp(b, { seed: s, init: shut, ...o }); await x.p.evaluate(() => { window.W = ms => new Promise(r => setTimeout(r, ms)); window.nums = () => usersCache.map(x => x.number).sort(); }); return x; };
const quiet = (errs, m = '') => ok(!errs.length, 'no page errors' + m + ' ' + errs.join(' | '));
const tests = {
  async start(b) {
    const { p, errs } = await open(b, seed());
    const r = await p.evaluate(async () => { const out = { nums: nums(), whole: __fake.log.some(x => x.path === '/users'), names: contacts.map(c => c.name) };
      await openChat(contacts.find(c => c.key === 'grp_one')); await W(700); out.carol = document.getElementById('messages-wrap').textContent.includes('Carol');
      out.first = lookupUser(7003) === undefined; await W(400); out.then = (lookupUser(7003) || {}).name; __fake.reset(); lookupUser(99998); await W(300); for (let i = 0; i < 5; i++) { lookupUser(99998); await W(80); } out.asks = __fake.log.filter(x => x.path === '/users/99998').length;
      return out; }).catch(e => ({ e: e.message }));
    ok([1111, 2222, 3333, 4444].every(n => r.nums.includes(n)) && !r.nums.some(n => n >= 7000), 'only the people this device deals with are loaded', r); ok(!r.whole, 'the whole list is never asked for');
    ok(r.names.includes('Bob Builder') && r.carol, 'names show in the chat list and in a group', r); ok(r.first && r.then === 'User 7003', 'someone unknown is fetched when a screen asks', r); ok(r.asks === 1, 'someone who does not exist is asked for once', r.asks); quiet(errs);
  },
  async find(b) { // people looked up by number
    const { p, errs } = await open(b, seed());
    const r = await p.evaluate(async () => { const out = {}, add = async n => { openModal('add-modal'); document.getElementById('add-num').value = n; await submitAdd(); await W(200); return document.getElementById('add-error').textContent; };
      out.dora = await add(5555); out.has = contacts.some(c => c.number === 5555 && c.name === 'Dora'); out.none = await add(99997); out.banned = await add(6666); await getUsers(); out.kept = !!lookupUser(5555);
      out.key = !!(await getDmAesKey(7005)); out.friend = (await getUsers(7006)).some(x => x.number === 7006); return out; }).catch(e => ({ e: e.message }));
    ok(r.dora === '' && r.has, 'adding a contact by number works', r); ok(/not registered/.test(r.none) && /banned/.test(r.banned), 'an unknown or banned number says so', r); ok(r.kept && r.key && r.friend, 'their key is found too', r); quiet(errs);
  },
  async save(b) { // a short list must never cost anyone their account
    const { p, errs } = await open(b, seed());
    const r = await p.evaluate(async () => { const out = {}, all = () => Object.keys(__fake.get('users')).length, before = all(); let us = await getUsers(); us.find(x => x.number === 1111).bio = 'changed'; await saveUsers(us); out.bio = __fake.get('users/1111/bio'); out.same = all() === before;
      us = await getUsers(); await saveUsers(us.filter(x => x.number === 1111)); out.short = all() === before; usersCache = []; await saveUsers([]); out.empty = all() === before; usersCache = []; await getUsers(); out.back = nums().includes(2222);
      _peopleGone.clear(); await fbdb.ref('users/2222/name').set('Bobby'); _peopleRead.clear(); await getUsers(); out.fresh = lookupUser(2222).name; await fbdb.ref('users/2222').remove(); _peopleRead.clear(); await getUsers(); out.gone = !lookupUser(2222); return out; });
    ok(r.bio === 'changed' && r.same, 'saving your own record changes nothing else', r); ok(r.short && r.empty, 'saving a short or empty list deletes nobody', r); ok(r.back && r.fresh === 'Bobby', 'records are read again, also after the memory was cleared', r); ok(r.gone, 'a deleted account goes from memory', r); quiet(errs);
  },
  async missing(b) {
    const { p, errs } = await open(b, seed());
    const r = await p.evaluate(async () => { const out = {}; out.real = await scbAccountMissing(1111, await getUsers()); out.none = await scbAccountMissing(33333, [{ number: 33333 }]); __fake.deny.push(/^\/users\/33333$/); out.refused = await scbAccountMissing(33333, []);
      const orig = fbdb.ref.bind(fbdb); fbdb.ref = q => q === '.info/connected' ? { once: async () => ({ val: () => false }) } : orig(q); out.offline = await scbAccountMissing(44444, []); fbdb.ref = orig; return out; });
    ok(!r.real && r.none, 'a missing account is noticed without the list', r); ok(!r.refused && !r.offline, 'a refused read or no connection never signs anyone out', r); quiet(errs);
  },
  async family(b) {
    const { p, errs } = await open(b, seed({ 'users/8001': u(8001, { name: 'Kid One', childOf: 1111 }), 'users/8002': u(8002, { name: 'Teen Two', linkedParent: 1111 }) }));
    const r = await p.evaluate(async () => { const out = {}, list = () => document.getElementById('scb-managed-list').textContent; window._parentWorker = async route => ({ ok: route === 'parent/children', status: 200, data: { children: [8001, 8002] } });
      _managedMode = 'linked'; await renderManagedAccounts(); out.linked = list(); _managedMode = 'child'; await renderManagedAccounts(); out.kids = list(); window._parentWorker = async () => ({ ok: false, status: 502, error: 'down' }); await renderManagedAccounts(); out.down = list(); return out; });
    ok(/Teen Two/.test(r.linked) && !/Kid One/.test(r.linked) && /Kid One/.test(r.kids), 'a parent sees their linked and child accounts', r); ok(/SCB-FAM-30/.test(r.down), 'and is told when the server does not answer', r); quiet(errs);
  },
  async google(b) { // "unknown" must not become "no account, make a new one"
    const { p, errs } = await open(b, seed());
    const r = await p.evaluate(async () => { const out = {}; window._googleAccountNumber = async () => undefined; const real = me; me = null; await googleAuthenticate({ sub: 'g1', email: 'g@x.com' }); out.err = document.getElementById('login-error').textContent; out.signup = !!_pendingGoogleSignup; me = real;
      window._googleAccountNumber = async () => 5555; await linkGoogleToCurrentAccount({ sub: 'g1', email: 'g@x.com' }); out.sub = me.googleSub || null; return out; });
    ok(/SCB-LINK-05/.test(r.err) && !r.signup, 'Google sign-in with no answer from the server says so', r); ok(r.sub === null, 'a Google account someone else uses can not be linked twice', r); quiet(errs);
  },
  async closed(b) { // flag off, but the list is closed
    const { p, errs } = await open(b, seed({}, {}));
    const r = await p.evaluate(async () => ({ n: nums(), by: peopleByNeed(), bob: (lookupUser(2222) || {}).name })); ok(r.by && r.bob === 'Bob Builder' && !r.n.includes(7001), 'if the list is refused, the app switches over by itself', r); quiet(errs);
  },
  async off(b) {
    const { p, errs } = await openApp(b, { seed: seed({}, {}) }); const r = await p.evaluate(async () => { await getUsers(); return { n: usersCache.length, by: peopleByNeed() }; }); ok(!r.by && r.n === 46, 'with the flag off nothing changes', r); quiet(errs);
  },
};
(async () => {
  const b = await engine.launch(), only = process.argv[2], todo = Object.entries(tests).filter(([n]) => !only || n === only); // two at a time
  const lane = async () => { for (let t; (t = todo.shift());) await t[1](b).catch(e => ok(false, t[0] + ' ran: ' + e.message.slice(0, 500))); };
  await Promise.all([lane(), lane()]);
  await b.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
