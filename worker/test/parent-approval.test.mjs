// Tests the Worker's blacklist routes. Run: node worker/test/blacklist.test.mjs
import './lib/etag.mjs';
import { generateKeyPairSync, createSign } from 'node:crypto';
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

// ---- signing keys for test sign-in tokens (the Worker fetches the public half) ----
const fb = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...fb.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64u = b => Buffer.from(b).toString('base64url');
function token(over = {}, key = fb.privateKey, kid = 'k1') {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://securetoken.google.com/p', aud: 'p', iat: now - 5, exp: now + 3000, sub: 'u1', firebase: { sign_in_provider: 'custom' }, number: '1', email: 'parent@x.com', ...over };
  const h = b64u(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  const sig = createSign('RSA-SHA256').update(h + '.' + p).sign(key).toString('base64url');
  return h + '.' + p + '.' + sig;
}

const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const AUD = readFileSync(join(here, '..', 'worker.js'), 'utf8').match(/GOOGLE_CLIENT_ID\s*=\s*'([^']+)'/)[1];
function proof(email = 'parent@x.com') {
  const now = Math.floor(Date.now() / 1000), b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = b({ alg: 'RS256', kid: 'g1' }) + '.' + b({ iss: 'https://accounts.google.com', aud: AUD, sub: 's1', iat: now - 5, exp: now + 3000, email, email_verified: true });
  return body + '.' + createSign('RSA-SHA256').update(body).sign(google.privateKey).toString('base64url');
}
let db; const reset = (users, priv = {}) => { db = { users, users_private: priv, rate_limits: {} }; };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'tok' });
  if (u.hostname === 'www.googleapis.com' && u.pathname.includes('securetoken')) return json({ keys: [jwk] });
  if (u.hostname === 'www.googleapis.com') return json({ keys: [{ ...google.publicKey.export({ format: 'jwk' }), kid: 'g1' }] });
  if (u.hostname === 'api.emailjs.com') { mailed = JSON.parse(init.body); return new Response('OK'); }
  if (u.hostname.endsWith('firebasedatabase.app')) {
    const parts = decodeURIComponent(u.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    let parent = db; for (let i = 0; i < parts.length - 1; i++) { if (parent[parts[i]] == null) parent[parts[i]] = {}; parent = parent[parts[i]]; }
    const last = parts[parts.length - 1]; const m = init.method || 'GET';
    if (m === 'GET') return json(parent[last] ?? null);
    if (m === 'PUT') { parent[last] = JSON.parse(init.body); return json(parent[last]); }
    if (m === 'PATCH') { const patch = JSON.parse(init.body), node = parent[last] || (parent[last] = {}); for (const [k, v] of Object.entries(patch)) { if (v === null) delete node[k]; else node[k] = v; } return json(node); }
    if (m === 'DELETE') { delete parent[last]; return json(null); }
  }
  throw new Error('unexpected fetch ' + url);
};
let mailed = null;
const MAIL = { EMAILJS_SERVICE_ID: 's', EMAILJS_TEMPLATE_ID: 't', EMAILJS_PUBLIC_KEY: 'p', EMAILJS_PRIVATE_KEY: 'k' };
async function call(path, body, ip = '203.0.113.7') {
  const res = await worker.fetch(new Request('https://w.test' + path, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), { SERVICE_ACCOUNT_JSON: SA, FIREBASE_PROJECT_ID: 'p', ...MAIL });
  return { status: res.status, body: await res.json() };
}
const kid = (n, extra = {}) => ({ number: n, name: 'enc:Kid' + n, birthdate: '2016-05-05', parentalConsentStatus: 'pending', ...extra });
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
let r;

console.log('who a parent sees');
reset({ 2001: kid(2001, { parentEmail: 'parent@x.com' }), 2002: kid(2002), 2003: kid(2003, { parentEmail: 'someone@else.com' }), 2004: kid(2004, { parentEmail: 'parent@x.com', parentalConsentStatus: 'approved' }), 1: { number: 1, name: 'Parent' } }, { 2002: { parentEmail: 'Parent@X.com' } });
r = await call('/parent/pending', { idToken: token() });
ok(r.status === 200 && r.body.children.map(c => c.number).sort().join() === '2001,2002', 'sees children whose email matches, in the shared record or the private one, ignoring case');
ok(!r.body.children.some(c => c.number === 2003 || c.number === 2004), 'not other people\'s children, and not ones already decided');
ok(Object.keys(r.body.children[0]).sort().join() === 'accountTier,name,number', 'only name, number and age group come back (never an email or birth date)');
r = await call('/parent/pending', { idToken: token({ email: 'other@x.com' }) }); ok(r.body.children.length === 0, 'a different parent sees nothing');
r = await call('/parent/pending', { idToken: token({ email: undefined }) }); ok(r.status === 200 && r.body.children.length === 0, 'an account with no email sees nothing');
reset({ 2001: kid(2001, { parentEmail: 'parent@x.com' }), users: [kid(3001, { parentEmail: 'parent@x.com' })], '02001': kid(2001, { parentEmail: 'parent@x.com' }) }); r = await call('/parent/pending', { idToken: token() });
ok(r.body.children.length === 1 && r.body.children[0].number === 2001, 'a planted "users" or zero-padded record cannot stand in for an account');
reset({ 1: kid(1, { parentEmail: 'parent@x.com' }) }); r = await call('/parent/pending', { idToken: token() }); ok(r.body.children.length === 0, 'an account is never its own pending child');

console.log('tokens that must be refused');
reset({ 2001: kid(2001, { parentEmail: 'parent@x.com' }) });
for (const [label, t] of [
  ['expired', token({ exp: Math.floor(Date.now() / 1000) - 10 })],
  ['another project', token({ aud: 'other', iss: 'https://securetoken.google.com/other' })],
  ['anonymous session', token({ firebase: { sign_in_provider: 'anonymous' }, number: undefined })],
  ['signed with a different key', token({}, other.privateKey)],
  ['unknown key id', token({}, fb.privateKey, 'nope')],
  ['not a token', 'abc'],
]) { r = await call('/parent/pending', { idToken: t }); ok(r.status === 401, label + ': 401'); }
r = await call('/parent/pending', {}); ok(r.status === 401, 'no token: 401');

console.log('deciding');
const fresh = () => reset({ 2001: kid(2001, { parentEmail: 'parent@x.com' }), 2002: kid(2002, { parentEmail: 'someone@else.com' }), 1: { number: 1, accountTier: 'adult' } });
fresh(); r = await call('/parent/decide', { idToken: token({ number: '1' }), googleCredential: proof(), childNumber: 2001, decision: 'approved' });
ok(r.status === 200 && db.users[2001].parentalConsentStatus === 'approved' && db.users[2001].parentNumber === 1, 'approve: status set and the parent\'s number recorded');
fresh(); r = await call('/parent/decide', { idToken: token(), googleCredential: proof(), childNumber: 2001, decision: 'denied' });
ok(r.status === 200 && db.users[2001].parentalConsentStatus === 'denied' && db.users[2001].parentNumber === undefined, 'deny: status set, no parent number');
fresh(); r = await call('/parent/decide', { idToken: token(), googleCredential: proof(), childNumber: 2002, decision: 'approved' });
ok(r.status === 403 && db.users[2002].parentalConsentStatus === 'pending', 'someone else\'s child: refused and unchanged');
fresh(); r = await call('/parent/decide', { idToken: token({ email: 'other@x.com' }), googleCredential: proof('other@x.com'), childNumber: 2001, decision: 'approved' });
ok(r.status === 403 && db.users[2001].parentalConsentStatus === 'pending', 'the wrong parent: refused and unchanged');
fresh(); await call('/parent/decide', { idToken: token(), googleCredential: proof(), childNumber: 2001, decision: 'approved' });
r = await call('/parent/decide', { idToken: token(), googleCredential: proof(), childNumber: 2001, decision: 'denied' });
ok(r.status === 409 && db.users[2001].parentalConsentStatus === 'approved', 'a decision already made cannot be flipped');
fresh(); r = await call('/parent/decide', { idToken: token(), googleCredential: proof(), childNumber: 2001, decision: 'maybe' }); ok(r.status === 400, 'a bad decision is refused');
r = await call('/parent/decide', { idToken: token(), googleCredential: proof(), childNumber: 'x', decision: 'approved' }); ok(r.status === 400, 'a bad child number is refused');
r = await call('/parent/decide', { idToken: token(), googleCredential: proof(), childNumber: 9999, decision: 'approved' }); ok(r.status === 403, 'a child that does not exist is refused');
reset({ 2001: kid(2001), 1: { number: 1, accountTier: 'adult' } }, { 2001: { parentEmail: 'parent@x.com' } }); r = await call('/parent/decide', { idToken: token(), googleCredential: proof(), childNumber: 2001, decision: 'approved' });
ok(r.status === 200 && db.users[2001].parentalConsentStatus === 'approved', 'works when the email is only in the owner-only area');
fresh(); r = await call('/parent/decide', { idToken: token({ firebase: { sign_in_provider: 'anonymous' }, number: undefined }), childNumber: 2001, decision: 'approved' });
ok(r.status === 401 && db.users[2001].parentalConsentStatus === 'pending', 'an anonymous session cannot decide');

fresh(); r = await call('/parent/decide', { idToken: token(), childNumber: 2001, decision: 'approved' });
ok(r.status === 403 && r.body.needProof && db.users[2001].parentalConsentStatus === 'pending', 'an account that only claims the parent email cannot decide');
fresh(); db.users[2001].parentEmail = 'parent@x.com'; r = await call('/parent/decide', { idToken: token({ number: '2001' }), googleCredential: proof(), childNumber: 2001, decision: 'approved' });
ok(r.status === 403 && db.users[2001].parentalConsentStatus === 'pending', 'a child cannot approve itself');
fresh(); await call('/send-otp', { email: 'parent@x.com' });
const ch = (await call('/send-otp', { email: 'parent@x.com' })).body.challenge;
const code2 = JSON.stringify(mailed).match(/(?<!\d)(\d{6})(?!\d)/)[1];
r = await call('/parent/decide', { idToken: token({ number: '1' }), childNumber: 2001, decision: 'approved', otpChallenge: ch, otpCode: code2 === '000000' ? '111111' : '000000' });
ok(r.status === 403 && db.users[2001].parentalConsentStatus === 'pending', 'a wrong emailed code is refused');
r = await call('/parent/decide', { idToken: token({ number: '1' }), childNumber: 2001, decision: 'approved', otpChallenge: ch, otpCode: code2 });
ok(r.status === 200 && db.users[2001].parentalConsentStatus === 'approved', 'the emailed code proves the mailbox');
reset({ 2001: kid(2001, { parentEmail: 'parent@x.com' }), 1: { number: 1, banned: true } }); r = await call('/parent/pending', { idToken: token() });
ok(r.status === 403, 'a banned account is refused');

console.log('a sign-in token with no email');
reset({ 2001: kid(2001, { parentEmail: 'parent@x.com' }), 1: { number: 1 } }, { 1: { email: 'Parent@x.com' }, 7: { email: 'else@x.com' } });
r = await call('/parent/pending', { idToken: token({ number: '1', email: '' }) });
ok(r.status === 200 && r.body.needProof === true && r.body.children.length === 0, 'asked to prove the mailbox, and told no name or number');
r = await call('/parent/pending', { idToken: token({ number: '7', email: '' }) }); ok(!r.body.needProof && !r.body.children.length, 'someone with another address is told nothing');
r = await call('/parent/pending', { idToken: token({ number: '1', email: '' }), googleCredential: proof() });
ok(r.body.children.map(c => c.number).join() === '2001', 'proof of the mailbox shows the child');
r = await call('/parent/pending', { idToken: token({ number: '1', email: '' }), otpChallenge: 'forged', otpCode: '123456' });
ok(r.status === 403 && r.body.needProof && !r.body.children, 'a made-up proof shows nothing');

console.log('admin lookup');
fresh(); r = await call('/admin/parent-email', { idToken: token({ number: '2015', email: 'owner@x.com' }), number: 2001 });
ok(r.status === 200 && r.body.parentEmail === 'parent@x.com', 'the owner can read a child\'s parent email');
r = await call('/admin/parent-email', { idToken: token({ number: '1' }), number: 2001 }); ok(r.status === 403 && r.body.parentEmail === undefined, 'anyone else is refused');
r = await call('/admin/parent-email', { idToken: token({ number: '2015' }), number: 'x' }); ok(r.status === 400, 'a bad number is refused');

console.log('limits');
fresh(); const st = []; for (let i = 0; i < 62; i++) st.push((await call('/parent/pending', { idToken: token() }, '192.0.2.88')).status);
ok(st.slice(0, 60).every(s => s === 200) && st[60] === 429, 'limited to 60 requests per hour per IP');
// ---- a parent link the account makes itself: the PIN stays on the server ----
{
  const { createHash, pbkdf2Sync } = await import('node:crypto');
  const PASS = 'grown-up-pass', stored = 'salt$' + createHash('sha256').update('salt:' + PASS).digest('hex');
  const teen = () => ({ 1: { number: 1, name: 'Teen', birthdate: '2012-01-01' }, 2: { number: 2, name: 'Grown', birthdate: '1985-01-01', pwd: stored } });
  const as1 = token({ number: '1' });
  const link = (pin, parentNumber = 2, password = PASS) => call('/parent/link', { idToken: as1, parentNumber, pin, password }, '198.51.100.1');
  const unlink = body => call('/parent/unlink', { idToken: as1, ...body }, '198.51.100.1');
  reset(teen());
  r = await call('/parent/link', { idToken: as1, parentNumber: 2, pin: '4821' }, '198.51.100.1'); ok(r.status === 403 && r.body.wrongPassword && !db.users[1].linkedParent && !db.parent_pins, 'link: refused without the parent\'s password');
  r = await link('4821', 2, 'guess'); ok(r.status === 403 && r.body.wrongPassword && !db.users[1].linkedParent, 'link: refused with a wrong password');
  reset(teen(), { 2: { birthdate: new Date(Date.now() - 17 * 365.25 * 864e5).toISOString().slice(0, 10) } });
  r = await link('4821'); ok(r.status === 403 && r.body.notAdult && !db.users[1].linkedParent, 'link: an under-18 parent is refused, by the private birth date');
  reset(teen()); delete db.users[2].birthdate; db.users[2].accountTier = 'minor';
  r = await link('4821'); ok(r.status === 403 && r.body.notAdult, 'link: no birth date and no adult age group is refused');
  db.users[2].accountTier = 'adult'; r = await link('4821'); ok(r.status === 200, 'link: no birth date but an adult age group is accepted');
  reset(teen()); db.users[2].accountTier = 'minor'; r = await link('4821'); ok(r.status === 200, 'link: a parent who signed up as a teen and is now grown is accepted');
  reset(teen()); db.users[2].banned = true; r = await link('4821'); ok(r.status === 404, 'link: a banned parent is refused');
  reset(teen()); const guesses = []; for (let i = 0; i < 40 && guesses.at(-1) !== 429; i++) guesses.push((await link('4821', 2, 'guess' + i)).status);
  r = await link('4821'); ok(guesses.at(-1) === 429 && r.status === 429 && !db.users[1].linkedParent, 'link: guessing the password is stopped, after ' + (guesses.length - 1) + ' tries');
  reset(teen());
  r = await link('12'); ok(r.status === 400 && !db.users[1].linkedParent, 'link: a short PIN is refused');
  r = await link('4821', 1); ok(r.status === 400, 'link: an account cannot be its own parent');
  r = await link('4821'); ok(r.status === 200 && db.users[1].linkedParent === 2 && db.parent_pins[1].hash && !db.users[1].parentalPin, 'link: saved, and no PIN hash on the account record');
  r = await link('9999'); ok(r.status === 409, 'link: an existing link cannot be replaced');
  db.users[1].restrictions = { noDm: true };
  r = await unlink({ pin: '0000' }); ok(r.status === 403 && r.body.wrongPin && db.users[1].linkedParent === 2, 'unlink: wrong PIN keeps the link');
  r = await unlink({ expired: true }); ok(r.status === 403 && db.users[1].linkedParent === 2, 'unlink: under 18 cannot end it by age');
  r = await unlink({ pin: '4821' }); ok(r.status === 200 && !db.users[1].linkedParent && !db.users[1].restrictions && !db.parent_pins[1], 'unlink: the right PIN ends it');
  reset(teen()); await link('4821');
  for (let i = 0; i < 5; i++) await unlink({ pin: '0000' });
  r = await unlink({ pin: '4821' }); ok(r.status === 429 && db.users[1].linkedParent === 2, 'unlink: guessing is stopped after five tries');
  const salt = Buffer.from('0123456789abcdef').toString('base64');
  const derived = pbkdf2Sync('5555', Buffer.from(salt, 'base64'), 600000, 32, 'sha256').toString('hex');
  reset(teen()); Object.assign(db.users[1], { linkedParent: 2, parentalPin: 'v3$600000$' + salt + '$' + createHash('sha256').update(derived).digest('hex') });
  r = await unlink({ pin: '5555', derived }); ok(r.status === 200 && !db.users[1].linkedParent, 'unlink: a link made before still opens with its PIN');
  reset(teen(), { 1: { birthdate: '2000-01-01' } }); db.users[1].linkedParent = 2;
  r = await unlink({ expired: true }); ok(r.status === 200 && !db.users[1].linkedParent, 'unlink: turning 18 ends the link');
}

{ // the accounts a parent looks after
  reset({ 1: kid(1), 2: kid(2, { linkedParent: 1 }), 3: kid(3, { childOf: '1' }), 4: kid(4, { linkedParent: 11 }), 5: kid(5), 6: kid(6, { childOf: 1, deleted: true }) });
  r = await call('/parent/children', { idToken: token() }); ok(r.status === 200 && r.body.children.sort().join() === '2,3', 'children: linked teens and child profiles, nobody else ' + JSON.stringify(r.body));
  ok(Object.keys(r.body).join() === 'children' && r.body.children.every(Number.isInteger), 'children: numbers only');
  r = await call('/parent/children', { idToken: token({ number: '5' }) }); ok(r.status === 200 && !r.body.children.length, 'children: someone with none gets an empty list');
  r = await call('/parent/children', {}); ok(r.status === 401, 'children: no token: 401');
}
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
