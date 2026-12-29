// The app asks the server to run the two-factor check (check2fa) and to name the recovery questions.
// Run: node worker/test/server-2fa.test.mjs
import { readFileSync } from 'node:fs';
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const src = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');
const { createHash } = await import('node:crypto');
const part = src.slice(src.indexOf('async function checkTwoFactor'), src.indexOf('async function addPrivatePassword'));
const check = new Function('sha256Hex', 'totpMatchStep', 'fetch', 'dbBaseUrl', part + '; return checkTwoFactor;')(
  async s => createHash('sha256').update(s).digest('hex'), async (s, c) => (c === '123456' ? 10 : null),
  async () => new Response('null', { headers: { ETag: 'e1' } }), () => 'https://db');
const user = { totpEnabled: true, totpSecret: 'ABC', trustedDevices: [{ hash: createHash('sha256').update('tok').digest('hex'), expiresAt: Date.now() + 1e6 }] };
let r = await check(user, 1234, { check2fa: true, trustedDeviceToken: 'tok' }, {}, 't'); ok(r.ok && r.via === 'trusted', 'a trusted device needs no code');
r = await check(user, 1234, { check2fa: true }, {}, 't'); ok(!r.ok && r.required && !r.wrongCode, 'another device is asked for a code');
r = await check(user, 1234, { check2fa: true, trustedDeviceToken: 'tok', totpCode: '000000' }, {}, 't'); ok(!r.ok && r.wrongCode, 'a wrong typed code is refused even on a trusted device');
r = await check(user, 1234, { check2fa: true, totpCode: '123456' }, {}, 't'); ok(r.ok && r.via === 'code', 'the right code is accepted');
const down = new Function('sha256Hex', 'totpMatchStep', 'fetch', 'dbBaseUrl', part + '; return checkTwoFactor;')(
  async s => s, async () => 10, async () => new Response('no', { status: 500 }), () => 'https://db');
let threw = false; try { await down({ totpEnabled: true }, 1234, { totpCode: '123456' }, {}, 't'); } catch (e) { threw = true; }
ok(threw, 'a second step that cannot be read refuses the sign-in');
ok(src.includes("body.check2fa === true || (typeof body.backupCode"), 'the sign-in route runs the check when asked');
const h = src.slice(src.indexOf('async function handleRecoveryQuestions'), src.indexOf('async function handleNumberFree'));
const route = new Function('getAccessToken', 'allowPerHour', 'callerIp', 'readJson', 'jsonResp', 'addPrivateSecQuestions', h + '; return handleRecoveryQuestions;')(
  async () => 't', async () => true, () => 'ip', async () => ({ secQuestions: [{ q: 'pet', hash: 'H1' }, { q: 'town', hash: 'H2' }] }), b => b, async () => {});
r = await route({ json: async () => ({ number: 1234 }) }, {}, {});
ok(r.questions.join() === 'pet,town' && !JSON.stringify(r).includes('H1'), 'only the question names are returned, never the hashes');
console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
