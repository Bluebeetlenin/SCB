// Tests the Worker's 2FA check against a fake database. Run: node worker/test/two-factor.test.mjs
import { generateKeyPairSync, createHmac, createHash, createSign } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'scb-worker-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(join(here, '..', 'worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default;

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 't@t.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });

// base32 + TOTP, written independently of the Worker's code
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
function b32(s){ let bits=''; for(const c of s) bits+=B32.indexOf(c).toString(2).padStart(5,'0'); const out=[]; for(let i=0;i+8<=bits.length;i+=8) out.push(parseInt(bits.slice(i,i+8),2)); return Buffer.from(out); }
function totp(step){ const c=Buffer.alloc(8); c.writeBigUInt64BE(BigInt(step)); const h=createHmac('sha1',b32(SECRET)).update(c).digest(); const o=h[h.length-1]&15; return String(((h[o]&0x7f)<<24|h[o+1]<<16|h[o+2]<<8|h[o+3])%1000000).padStart(6,'0'); }
const now = () => Math.floor(Date.now()/1000/30);
const sha = s => createHash('sha256').update(s).digest('hex');

const PWD = 'a'.repeat(64);
const gKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
function googleCredential(sub) {
  const t = Math.floor(Date.now() / 1000), enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const input = enc({ alg: 'RS256', kid: 'g1' }) + '.' + enc({ iss: 'accounts.google.com', aud: '838238846995-462tmfqv9p4mthurorumg30d2uq4qin1.apps.googleusercontent.com', sub, iat: t - 5, exp: t + 600 });
  return input + '.' + createSign('RSA-SHA256').update(input).sign(gKey.privateKey).toString('base64url');
}
let db, etags, mails = [], mailDown = false;
function reset(user){ db = { users: { 1111: user }, users_private: {}, rate_limits: {} }; etags = new Map(); }
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const json = (b, status = 200, headers = {}) => new Response(JSON.stringify(b), { status, headers });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'api.emailjs.com') { mails.push(JSON.parse(init.body).template_params); return mailDown ? json('no', 500) : json('OK'); }
  if (u.href === 'https://www.googleapis.com/oauth2/v3/certs') return json({ keys: [{ ...gKey.publicKey.export({ format: 'jwk' }), kid: 'g1' }] });
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    const method = init.method || 'GET';
    let parent = db, i = 0;
    for (; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1]; const path = parts.join('/');
    if (method === 'GET') return json(parent[last] ?? null, 200, { ETag: 'e' + (etags.get(path) || 0) });
    if (method === 'PUT') { parent[last] = JSON.parse(init.body); etags.set(path, (etags.get(path) || 0) + 1); return json(parent[last]); }
    if (method === 'DELETE') { delete parent[last]; return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
// Passkey assertion (same recipe as worker/test/passkeys.test.mjs), used only to prove a
// passkey login stays exempt from 2FA even with totpEnabled - everything else needs a code.
const SITE = 'socloudybro.vercel.app', ORIGIN = 'https://' + SITE;
const pkKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const spki = k => k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const pkEntry = { id: 'cred-A', publicKeySpki: spki(pkKey), name: 'Phone', createdAt: 1 };
async function passkeyAssertion() {
  const ch = await (await worker.fetch(new Request('https://w.test/passkey-challenge'), { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p' })).json();
  const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: ch.challenge, origin: ORIGIN }));
  const authData = Buffer.concat([createHash('sha256').update(Buffer.from(SITE)).digest(), Buffer.from([0x05]), Buffer.alloc(4)]);
  const signature = createSign('SHA256').update(Buffer.concat([authData, createHash('sha256').update(clientData).digest()])).sign(pkKey.privateKey);
  return { credentialId: 'cred-A', clientDataJSON: clientData.toString('base64'), authenticatorData: authData.toString('base64'), signature: signature.toString('base64'), challengeToken: ch.challengeToken };
}

const baseUser = (extra = {}) => ({ number: 1111, email: 'a@x.com', pwd: 'v3$x$y$' + sha(PWD), ...extra });
async function mint(body, enforce = '1') {
  const res = await worker.fetch(new Request('https://w.test/mint-token', { method: 'POST', body: JSON.stringify({ number: 1111, ...body }) }),
    { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p', ENFORCE_2FA: enforce });
  return { status: res.status, body: await res.json() };
}
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const twoFa = (extra = {}) => reset(baseUser({ totpEnabled: true, totpSecret: SECRET, ...extra }));
let r;

console.log('account without 2FA');
reset(baseUser()); r = await mint({ password: PWD });
ok(r.status === 200 && r.body.token && r.body.twoFa === 'not-required', 'password alone signs in');

console.log('2FA on, enforcement off (the safe default)');
twoFa(); r = await mint({ password: PWD }, '0');
ok(r.status === 200 && r.body.token && r.body.twoFa === 'off', 'old behaviour unchanged until you turn it on (reply says nothing was checked)');

console.log('2FA on, enforcement on');
twoFa(); r = await mint({ password: PWD });
ok(r.status === 403 && r.body.need2fa && !r.body.token, 'password alone is refused when 2FA is enforced');
twoFa(); r = await mint({ password: PWD, totpCode: totp(now()) });
ok(r.status === 200 && r.body.token && r.body.twoFa === 'verified', 'password + correct code signs in, and the reply says the code was checked');
twoFa(); r = await mint({ password: PWD, totpCode: totp(now() - 1) });
ok(r.status === 200, 'code from the previous 30s window is accepted');
twoFa(); r = await mint({ password: PWD, totpCode: totp(now() - 5) });
ok(r.status === 401 && r.body.need2fa && !r.body.token, 'an old code is rejected');
twoFa(); r = await mint({ password: 'b'.repeat(64), totpCode: totp(now()) });
ok(r.status === 401 && !r.body.need2fa, 'wrong password is still just "invalid credentials"');
twoFa(); r = await mint({ totpCode: totp(now()) });
ok(r.status === 400, 'a code without any password proof is refused');

console.log('a code works once');
twoFa(); await mint({ password: PWD, totpCode: totp(now()) });
r = await mint({ password: PWD, totpCode: totp(now()) });
ok(r.status === 401 && r.body.need2fa && !r.body.token, 'the same code a second time is refused');
twoFa(); await mint({ password: PWD, totpCode: totp(now()) });
r = await mint({ password: PWD, totpCode: totp(now() - 1) });
ok(r.status === 401, 'an older code after a newer one is refused');
twoFa(); await mint({ password: PWD, totpCode: totp(now() - 1) });
r = await mint({ password: PWD, totpCode: totp(now()) });
ok(r.status === 200, 'a newer code after an older one is accepted');
twoFa(); await mint({ password: PWD, totpCode: totp(now()) });
ok(db.users_private[1111] && db.users_private[1111].totpLastStep === now(), 'the step is remembered in the owner-only area, not on the shared record');
ok(db.users[1111].totpLastStep === undefined, 'nothing is added to the shared record');

console.log('"just check" (the app re-checks a password and wants no session)');
twoFa(); r = await mint({ password: PWD, checkOnly: true });
ok(r.status === 200 && r.body.ok && !r.body.token, 'right password: answered yes, nothing issued, no code needed');
twoFa(); r = await mint({ password: 'b'.repeat(64), checkOnly: true });
ok(r.status === 401, 'wrong password: refused');
twoFa(); for (let i = 0; i < 4; i++) await mint({ password: PWD, totpCode: '000000' });
await mint({ password: PWD, checkOnly: true });
r = await mint({ password: PWD, totpCode: '000000' });
const r2 = await mint({ password: PWD, totpCode: totp(now()) });
ok(r.status === 401 && r2.status === 429, 'checking a password does not reset the code-guess counter');

console.log('trusted devices');
twoFa({ trustedDevices: [{ hash: sha('dev-token'), expiresAt: Date.now() + 1e6 }] });
r = await mint({ password: PWD, trustedDeviceToken: 'dev-token' });
ok(r.status === 200 && r.body.token && r.body.twoFa === 'trusted', 'a trusted device skips the code and the reply says so');
r = await mint({ password: PWD, trustedDeviceToken: 'someone-elses' });
ok(r.status === 403, 'an unknown device token does not');
twoFa({ trustedDevices: [{ hash: sha('dev-token'), expiresAt: Date.now() - 1 }] });
r = await mint({ password: PWD, trustedDeviceToken: 'dev-token' });
ok(r.status === 403, 'an expired trusted device does not');

console.log('guessing is limited');
twoFa();
const statuses = [];
for (let i = 0; i < 6; i++) statuses.push((await mint({ password: PWD, totpCode: '000000' })).status);
ok(statuses.slice(0, 5).every(s => s === 401) && statuses[5] === 429, 'locked out after 5 wrong codes: ' + statuses.join(','));
r = await mint({ password: PWD, totpCode: totp(now()) });
ok(r.status === 429, 'even the right code is refused while locked');
twoFa(); for (let i = 0; i < 4; i++) await mint({ password: PWD, totpCode: '000000' });
await mint({ password: PWD });   // password right, code missing: must NOT reset the counter
r = await mint({ password: PWD, totpCode: '000000' });
const r3 = await mint({ password: PWD, totpCode: totp(now()) });
ok(r.status === 401 && r3.status === 429, 'a correct password does not reset the code-guess counter');

console.log('secret kept in users_private (the later migration)');
reset(baseUser({ totpEnabled: true })); db.users_private[1111] = { totpSecret: SECRET };
r = await mint({ password: PWD });
ok(r.status === 403, 'still enforced when the secret is only in users_private');
r = await mint({ password: PWD, totpCode: totp(now()) });
ok(r.status === 200, 'and accepts the right code');

console.log('security-question recovery needs a code too (fixed Dec 22 2026)');
// Legacy "salt$hash" format verifyPasswordHash() accepts directly from plain answer text.
const secHash = a => 's$' + sha('s:' + a);
const secQs = () => ([{ hash: secHash('a') }, { hash: secHash('b') }]);
twoFa({ secQuestions: secQs() });
r = await mint({ secAnswers: ['a', 'b'] });
ok(r.status === 403 && r.body.need2fa && !r.body.token, 'the two answers alone are refused when 2FA is enforced - this used to sign in with no code at all');
twoFa({ secQuestions: secQs() });
r = await mint({ secAnswers: ['a', 'b'], totpCode: totp(now()) });
ok(r.status === 200 && r.body.token && r.body.twoFa === 'verified', 'the answers plus the right code sign in');
twoFa({ secQuestions: secQs() });
r = await mint({ secAnswers: ['a', 'b'], totpCode: '000000' });
ok(r.status === 401 && r.body.need2fa, 'the answers plus a wrong code are refused');
twoFa({ secQuestions: secQs() });
r = await mint({ secAnswers: ['wrong', 'wrong'], totpCode: totp(now()) });
ok(r.status === 401 && !r.body.need2fa, 'wrong answers are still just "invalid credentials", even with a right code');

console.log('a passkey is still exempt (it is already a hardware-backed second factor)');
twoFa({ passkeys: [pkEntry] });
r = await mint({ passkeyAssertion: await passkeyAssertion() });
ok(r.status === 200 && r.body.token && r.body.twoFa === 'not-required', 'a passkey alone signs in, even with 2FA turned on and enforced');

console.log('backup codes');
const bc = (code) => sha('scb-backup:1111:' + code);
const withCodes = (list, extra = {}) => { twoFa(extra); db.users_private[1111] = { backupCodes: Object.fromEntries(list.map(c => [bc(c), true])) }; };
withCodes(['ABCD2345', 'WXYZ6789']);
r = await mint({ password: PWD, backupCode: 'ABCD-2345' });
ok(r.status === 200 && r.body.token && r.body.twoFa === 'verified', 'a backup code signs in (enforcement on)');
r = await mint({ password: PWD, backupCode: 'ABCD-2345' });
ok(r.status === 401 && r.body.need2fa, 'the same backup code never works twice');
r = await mint({ password: PWD, backupCode: 'wxyz 6789' });
ok(r.status === 200, 'case, spaces and dashes do not matter');
withCodes(['ABCD2345']);
r = await mint({ password: PWD, backupCode: 'ABCD2346' });
ok(r.status === 401, 'a wrong backup code is refused');
r = await mint({ password: PWD, backupCode: 'ABC' });
ok(r.status === 401, 'a code of the wrong length is refused');
withCodes(['ABCD2345']);
r = await mint({ password: PWD, backupCode: 'ABCD2345' }, '0');
ok(r.status === 200 && r.body.twoFa === 'verified', 'works with enforcement off too, and says it was checked');
withCodes(['ABCD2345']);
r = await mint({ password: PWD, backupCode: 'ZZZZ2345' }, '0');
ok(r.status === 401, 'enforcement off: a wrong code is still refused when one is sent');
reset(baseUser()); db.users_private[1111] = { backupCodes: { [bc('ABCD2345')]: true } };
r = await mint({ password: PWD, backupCode: 'ABCD2345' }, '0');
ok(r.status === 200 && r.body.twoFa === 'not-required', 'an account without 2FA ignores backup codes');
withCodes(['ABCD2345']);
const wrong = []; for (let i = 0; i < 6; i++) wrong.push((await mint({ password: PWD, backupCode: 'QQQQ2222' })).status);
ok(wrong.slice(0, 5).every(s => s === 401) && wrong[5] === 429, 'wrong backup codes count toward the same lockout: ' + wrong.join(','));


console.log('2FA follows the proof that was checked, not extra fields sent with it');
twoFa({ googleSub: 'g-1' }); r = await mint({ googleCredential: googleCredential('g-1') });
ok(r.status === 403 && r.body.need2fa && !r.body.token, 'Google sign-in asks for a code');
twoFa({ googleSub: 'g-1' }); r = await mint({ googleCredential: googleCredential('g-1'), passkeyAssertion: {} });
ok(r.status === 403 && r.body.need2fa && !r.body.token, 'an unchecked passkey field does not skip the code');
console.log('two-factor is on but its secret is gone');
const gone = (proof, extra = {}) => { reset(baseUser({ totpEnabled: true, ...extra })); if (proof) db.account_proofs = { 1111: { email: 'me@x.com', emailAt: 1 } }; mails = []; };
gone(true); r = await mint({ password: PWD });
ok(r.status === 403 && r.body.need2fa && !r.body.token, 'the password alone does not get in');
ok(mails.length === 1 && mails[0].to_email === 'me@x.com' && r.body.mailed === 'm***@x.com', 'a code goes to the confirmed email, and only part of the address is shown');
ok(!JSON.stringify(r.body).includes(mails[0].code), 'the code is not in the reply');
await mint({ password: PWD }); ok(mails.length === 1, 'asking again at once sends no second email');
r = await mint({ password: PWD, totpCode: mails[0].code === '123456' ? '654321' : '123456' }); ok(r.status === 401 && !r.body.token, 'a wrong code is refused');
r = await mint({ password: 'b'.repeat(64), totpCode: mails[0].code }); ok(r.status === 401 && !r.body.token, 'the code without the password is refused');
r = await mint({ password: PWD, totpCode: mails[0].code }); ok(r.status === 200 && r.body.twoFa === 'verified' && r.body.redo2fa === true, 'the emailed code signs in, and the app is told to set two-factor up again');
ok(!r.body.deviceMark && !db.device_marks, 'but does not make the device a known one for recovery');
r = await mint({ password: PWD, totpCode: mails[0].code }); ok(r.status === 403 && !r.body.token && mails.length === 2, 'the same code does not work twice: a new one is sent instead');
gone(true); r = await mint({ password: PWD, totpCode: '123456' }); ok(r.status === 403 && r.body.mailed && mails.length === 1, 'a code typed before one was sent is answered by sending one');
gone(true); mailDown = true; r = await mint({ password: PWD }); mailDown = false; ok(r.status === 502 && !r.body.token, 'if the email cannot be sent, nobody gets in without a code');
gone(true, { trustedDevices: [{ hash: sha('dev-token'), expiresAt: Date.now() + 1e6 }] }); r = await mint({ password: PWD, trustedDeviceToken: 'dev-token' });
ok(r.status === 200 && r.body.twoFa === 'trusted' && !mails.length, 'a remembered device still needs no code');
gone(true); db.users_private[1111] = { backupCodes: { [bc('ABCD2345')]: true } }; r = await mint({ password: PWD, backupCode: 'ABCD2345' }); ok(r.status === 200, 'a backup code still works');
gone(false); r = await mint({ password: PWD }); ok(r.status === 200 && r.body.redo2fa === true && !mails.length, 'with no confirmed email the person is not shut out, and is told');
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
