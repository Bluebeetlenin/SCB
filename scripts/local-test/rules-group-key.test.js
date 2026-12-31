// The published database rules let an ordinary member save a group's first key, ask for a key and pass one on.
// Database emulator, fake data. Run: node scripts/local-test/rules-group-key.test.js
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
require('../java-on-path');
const JAR = path.join(os.homedir(), '.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'), PORT = 9341;
if (!fs.existsSync(JAR)) { console.log('SKIP group key rules test (emulator jar not found)'); process.exit(0); }
const rules = fs.readFileSync(path.join(__dirname, '../../DATABASE_RULES_LIVE_2026-12-31.json'), 'utf8');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = n => b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iat: 1, exp: 9999999999, auth_time: 1, user_id: 'u' + n, sub: 'u' + n, uid: 'u' + n, number: String(n), firebase: { sign_in_provider: 'custom', identities: {} } }) + '.';
const send = (method, p, body, who) => fetch('http://127.0.0.1:' + PORT + p + '?ns=demo-key' + (who ? '&auth=' + token(who) : ''), { method, body: JSON.stringify(body), headers: who ? {} : { Authorization: 'Bearer owner' }, signal: AbortSignal.timeout(8000) }).then(r => r.status);
(async () => {
  const emu = spawn('java', ['-jar', JAR, '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await send('GET', '/.json'); break; } catch (e) { await new Promise(r => setTimeout(r, 500)); } }
    const put = await fetch('http://127.0.0.1:' + PORT + '/.settings/rules.json?ns=demo-key', { method: 'PUT', body: rules, headers: { Authorization: 'Bearer owner' }, signal: AbortSignal.timeout(8000) });
    ok(put.ok, 'the published rules load');
    for (const n of [1111, 2222, 3333]) await send('PUT', '/users/' + n + '.json', { number: n, name: 'U' + n });
    const set = { 1111: true, 2222: true, 3333: true }, copy = { by: 2222, iv: 'x', ct: 'y' };
    await send('PUT', '/conversations/grp_1.json', { key: 'grp_1', type: 'group', name: 'G', members: [1111, 2222, 3333], participants: [1111, 2222, 3333], memberSet: set, admins: [1111], messages: [{ id: 'a', from: 1111, time: 1, text: 'x' }] });
    ok(await send('PUT', '/conversations/grp_1/wrappedKeys.json', { 1111: copy, 2222: copy }, 2222) === 200, 'a member who is not an admin saves the first key');
    ok(await send('PUT', '/conversations/grp_1/keyWanted.json', { 3333: 5 }, 3333) === 200, 'a member asks for the key');
    ok(await send('PATCH', '/conversations/grp_1.json', { wrappedKeys: { 1111: copy, 2222: copy, 3333: copy }, keyWanted: null }, 2222) === 200, 'a member passes the key on');
  } finally { emu.kill(); }
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
