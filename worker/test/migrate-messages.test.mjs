// POST /migrate/messages: moving chat messages to one record each, and back. Made-up data, no network.
// Also checks the Worker and the app write a message in exactly the same shape.
import './lib/etag.mjs';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join, dirname } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'scb-worker-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(join(here, '..', 'worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), fb = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 't@t.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const jwk = { ...fb.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }, b64u = b => Buffer.from(b).toString('base64url');
const token = number => { const now = Math.floor(Date.now() / 1000), h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })), p = b64u(JSON.stringify({ iss: 'https://securetoken.google.com/p', aud: 'p', iat: now - 5, exp: now + 3000, sub: 'u' + number, firebase: { sign_in_provider: 'custom' }, number: String(number) })); return h + '.' + p + '.' + createSign('RSA-SHA256').update(h + '.' + p).sign(fb.privateKey).toString('base64url'); };
let failed = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? ' ' + JSON.stringify(x).slice(0, 300) : '')); if (!c) failed++; };
let db, calls = 0, most = 0;
const prune = v => { if (!v || typeof v !== 'object') return v; for (const k of Object.keys(v)) { const x = prune(v[k]); if (x === null || x === undefined) delete v[k]; } return Object.keys(v).length ? v : null; };
const setPath = (parts, val) => { let p = db; for (const k of parts.slice(0, -1)) p = p[k] = p[k] && typeof p[k] === 'object' ? p[k] : {}; if (val === null) delete p[parts.at(-1)]; else p[parts.at(-1)] = val; };
globalThis.fetch = async (url, init = {}) => {
  calls++; const u = new URL(url), json = b => new Response(JSON.stringify(b), { status: 200, headers: { ETag: 'e1' } });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [jwk] });
  if (!u.hostname.endsWith('firebasedatabase.app')) throw new Error('unexpected fetch ' + url);
  const parts = u.pathname.replace(/\.json$/, '').split('/').filter(Boolean).map(decodeURIComponent), m = init.method || 'GET';
  if (m === 'PATCH') { const b = JSON.parse(init.body); for (const k of Object.keys(b)) { if (/[.#$\[\]]/.test(k)) throw new Error('bad key ' + k); setPath(parts.concat(k.split('/')), b[k]); } prune(db); return json(b); }
  if (m === 'PUT') { setPath(parts, JSON.parse(init.body)); prune(db); return json({}); }
  let n = db; for (const p of parts) n = n == null ? null : n[p];
  if (u.searchParams.get('shallow')) return json(n && typeof n === 'object' ? Object.fromEntries(Object.keys(n).map(k => [k, true])) : n ?? null);
  return json(n ?? null);
};
const env = { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' }; let ip = 1;
const one = async (mode, after = '', who = 2015) => { calls = 0; const r = await worker.fetch(new Request('https://w.test/migrate/messages', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.' + (ip++ % 250), Origin: 'https://socloudybro.vercel.app' }, body: JSON.stringify({ idToken: token(who), mode, after }) }), env, { waitUntil() {} }); most = Math.max(most, calls); return { s: r.status, b: await r.json() }; };
const all = async mode => { const sum = {}; let after = ''; for (let i = 0; i < 50; i++) { const r = await one(mode, after); if (r.s !== 200) return r; for (const [k, v] of Object.entries(r.b)) if (typeof v === 'number') sum[k] = (sum[k] || 0) + v; if (r.b.done) return { s: 200, b: sum, calls: i + 1 }; after = r.b.next; } throw new Error('never done'); };
const clone = v => JSON.parse(JSON.stringify(v));
// The app's own functions, straight from its files.
const data = readFileSync(join(here, '../../js/core/data.js'), 'utf8').replace(/\r/g, ''), store = readFileSync(join(here, '../../js/core/messages.js'), 'utf8').replace(/\r/g, '');
const app = vm.createContext({ setTimeout, clearTimeout, console });
vm.runInContext(data.slice(data.indexOf('const _SCB_GAME_ROLES'), data.indexOf('// The one place a loaded record is made safe')) + '\nfunction isFeatureEnabled(){}\n' + store + '\nthis.enc=mtEncode;this.list=_mtList;', app);
const T = 1.79e12;
const rich = [
  { id: 'a1', from: 1111, time: T, ctext: { ct: 'x', iv: 'y' }, seen: [2222, 1111], reactions: { '👍': [1111, 2222], '#️⃣': [2222] }, pending: true },
  { id: 'dot.id', from: 2222, time: T + 1, text: 'old', channelId: 'news', replyTo: { id: 'a1', from: 1111 } },
  { id: 'p1', from: 2222, time: T + 2, cpoll: { cq: 'q', creator: 2222, options: [{ ct: 'a', votes: [1111] }, { ct: 'b' }] } },
  { id: 'e1', from: 1111, time: T + 3, cevt: 'z', rsvp: { u2222: 'yes' } }, { type: 'system', time: T + 4, text: 'joined' }, null,
  { id: 'g1', from: 1111, time: T + 5, game: { type: 'tictactoe', id: 'g', board: ['X', null, 'O'], players: [1111, 2222] } } ];
const reset = () => { db = { dev_unlock: { 2015: { until: Date.now() + 600000, at: 0 } }, conversations: { conversations: { x: 1 } } };
  db.conversations.dm_1111_2222 = { key: 'dm_1111_2222', type: 'dm', participants: [1111, 2222], messages: clone(rich) };
  for (let i = 0; i < 12; i++) db.conversations['grp_' + String(i).padStart(2, '0')] = { key: 'grp_' + i, type: 'group', members: [1111, 3333], memberSet: { 1111: true, 3333: true }, messages: Array.from({ length: 30 }, (_, j) => ({ id: 'm' + j, from: 3333, time: T + j, text: 't' + j })) };
  db.conversations.empty = { key: 'empty', type: 'dm' }; };
const DM = 'dm_1111_2222';
reset(); const before = clone(db);
ok((await one('dry', '', 1111)).s === 403, 'only the owner'); ok((await one('nope')).s === 400, 'a wrong mode is refused');
delete db.dev_unlock; ok((await one('copy')).s === 403, 'copying needs the developer key'); reset();
let r = await all('dry'); ok(r.b.old === 366 && r.b.toCopy === 366 && !db.chat_messages, 'dry counts and changes nothing', r); ok(r.calls > 2, 'in several small calls');
r = await all('strip'); ok(r.b.notSafe === 13 && db.conversations[DM].messages.length === 7, 'strip refuses before a copy', r.b);
r = await all('copy'); ok(r.b.changed === 366 && r.b.failed === 0, 'every message is copied', r.b);
ok(JSON.stringify(Object.keys(db.conversations[DM].memberSet)) === '["1111","2222"]', 'a chat with no member index gets one'); ok(db.conversations[DM].messages, 'the old list is still there');
const store1 = db.chat_messages[DM]; const sorted = v => v && typeof v === 'object' ? (Array.isArray(v) ? v.map(sorted) : Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])]))) : v;
for (const m of rich.filter(m => m && m.id)) { const mine = store1[Object.keys(store1).find(k => store1[k].id === m.id)]; ok(JSON.stringify(sorted(prune(clone(mine)))) === JSON.stringify(sorted(prune(clone(app.enc(m))))), 'the app would store ' + m.id + ' the same way', [mine, app.enc(m)]); }
const back = Object.fromEntries(clone(app.list(store1)).map(m => [m.id, m]));
ok(back.a1.reactions['#️⃣'][0] === 2222 && back.a1.seen.length === 2 && back.p1.cpoll.options[0].votes[0] === 1111 && back['dot.id'].text === 'old' && !('pending' in back.a1), 'and the app reads them back whole', back);
// The app still uses the old list (flag off), so the next copy has to follow what happened there.
const ids = () => Object.keys(db.chat_messages[DM]).sort().join(), L = () => db.conversations[DM].messages, was = clone(db), count = Object.keys(db.chat_messages[DM]).length;
db.conversations[DM].messages = L().filter(m => m.id !== 'dot.id'); L().find(m => m.id === 'a1').edited = true; L().find(m => m.id === 'p1').cpoll.options[1].votes = [2222];
r = await all('copy'); const nowDm = db.chat_messages[DM];
ok(r.b.failed === 0 && Object.keys(nowDm).length === count - 1 && !Object.values(nowDm).some(m => m.id === 'dot.id'), 'before the switch, a message deleted since the last copy goes from the new store too', ids());
ok(nowDm.a1.edited === true && nowDm.p1.votes.o1[2222] === true, 'and edits and votes come along');
db.conversations.grp_02.messages.shift(); r = await all('copy'); ok(Object.keys(db.chat_messages.grp_02).length === 29, 'also the very first message of a chat');
db.conversations.grp_00.messages = Array.from({ length: 130 }, (_, j) => ({ id: 'm' + j, from: 3333, time: T + j, text: 't' + j })); await all('copy');
db.conversations.grp_00.messages = db.conversations.grp_00.messages.slice(20).filter(m => m.id !== 'm60'); r = await all('copy'); ok(Object.keys(db.chat_messages.grp_00).length === 129 && !db.chat_messages.grp_00.m60, 'old messages the app cut off to save room are kept');
db.conversations.grp_01.messages = null; r = await all('copy'); ok(!db.chat_messages.grp_01, 'a chat where everything was deleted ends up empty', db.chat_messages.grp_01);
db = was; db.admin_site = { feature_flags: { msg_tree: true } };
r = await all('copy'); ok(r.b.changed === 0, 'after the switch, copying again changes nothing', r.b);
delete db.chat_messages[DM].a1; db.conversations[DM].messages.push({ id: 'late', from: 2222, time: T + 9, text: 'from an old tab' });
r = await all('copy'); ok(r.b.changed === 1 && db.chat_messages[DM].late && !db.chat_messages[DM].a1, 'a later copy adds new ones and does not bring a deleted one back', r.b);
// Back to the old way.
db.chat_messages[DM].fresh = { id: 'fresh', from: 1111, time: T + 10, text: 'new way', o: 'general|' + (T + 10), seen: { 2222: true } }; db.chat_messages.dm_born = { q: { id: 'q', from: 1111, time: T, text: 'only here', o: 'general|' + T } }; db.conversations.dm_born = { key: 'dm_born', type: 'dm', participants: [1111, 4444] };
r = await all('restore'); const list = db.conversations[DM].messages; ok(r.b.failed === 0 && list.some(m => m.id === 'fresh' && m.seen[0] === 2222) && !list.some(m => m.id === 'a1') && !('o' in list[0]), 'restore puts the new store back on the chat', list.map(m => m.id));
ok(db.conversations.dm_born.messages[0].id === 'q', 'also for a chat that never had an old list');
db.conversations[DM].messages = list.filter(m => m.id !== 'late').map(m => m.id === 'fresh' ? { ...m, text: 'edited' } : m);
r = await all('copy'); ok(!db.chat_messages[DM].late && db.chat_messages[DM].fresh.text === 'edited', 'a copy after a restore follows what happened on the old list');
r = await all('strip'); ok(r.b.notSafe === 0 && !db.conversations[DM].messages && db.conversations[DM].msgTree === true && db.chat_messages[DM].fresh, 'strip removes the old lists and marks the chats', r.b);
r = await all('restore'); ok(db.conversations[DM].messages.length === Object.keys(db.chat_messages[DM]).length && !db.conversations[DM].msgTree, 'and restore still undoes that');
ok(most <= 45, 'no call makes more requests than the free plan allows (50)', most);
process.exit(failed ? 1 : 0);
