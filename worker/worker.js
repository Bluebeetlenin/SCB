// Cloudflare Worker: Custom Auth Token Minting, email codes and API proxies
// Deploy at: socloudybro-firebase-rules.steveemil7.workers.dev
//
// Required secrets/vars:
//   FIREBASE_PROJECT_ID   = "socloudybro-b8606"   (plain var)
//   SERVICE_ACCOUNT_JSON = <full service account key JSON>  (SECRET)
//   EMAILJS_SERVICE_ID    = <EmailJS Service ID, e.g. "service_xxxxxxx">  (SECRET)
//   EMAILJS_TEMPLATE_ID   = <EmailJS Template ID, e.g. "template_xxxxxxx">  (SECRET)
//   EMAILJS_PUBLIC_KEY    = <EmailJS Public Key>  (SECRET)
//   EMAILJS_PRIVATE_KEY   = <EmailJS Private Key>  (SECRET)
//   WEB3FORMS_ACCESS_KEY  = <Web3Forms key>  (SECRET — moved from client source)
//
// CHANGES IN THIS VERSION:
//   - New password format "v3": the device does the slow hashing and this Worker
//     compares a SHA-256. POST /hash-params tells the device how to do it.
//   - Face descriptors and backup PINs are no longer accepted as sign-in proof.
//   - Passkeys must come from the production site, with the device's own user
//     check, and each challenge works once.
//   - handleMintToken checks the account record first and reads
//     users_private/<number>/pwd only when the record has no password.
//   - POST /report: proxy endpoint for Web3Forms submissions — keeps the
//     Web3Forms access key server-side as a Worker secret instead of
//     embedding it in the client HTML. Add WEB3FORMS_ACCESS_KEY as a
//     Worker secret in the Cloudflare dashboard.

// Accept production and any Vercel preview/branch deployment for this project.
function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (origin === 'https://socloudybro.vercel.app') return true;
  // Our own Vercel previews only: socloudybro-<hash or git-branch>-syntax-group.vercel.app
  try {
    const u = new URL(origin);
    return u.protocol === 'https:' && u.port === '' &&
           /^socloudybro-[a-z0-9-]+-syntax-group\.vercel\.app$/.test(u.hostname);
  } catch { return false; }
}
const ALLOWED_ORIGIN = 'https://socloudybro.vercel.app';
const GOOGLE_CLIENT_ID = '838238846995-462tmfqv9p4mthurorumg30d2uq4qin1.apps.googleusercontent.com';
// Accounts older than this keep their password on the account record.
const PRIVATE_PASSWORDS_SINCE = Date.UTC(2026, 9, 12);

// Shown by GET /health so the Admin Testing tab can tell which Worker is live.
const WORKER_VERSION = '2026-12-25-server-2fa-3';

let _jwksCache = null;
let _jwksCacheAt = 0;
const JWKS_TTL_MS = 10 * 60 * 1000;

export default {
  async fetch(req, env) {
    const reqOrigin = req.headers.get('Origin') || '';
    const corsHeaders = {
      'Access-Control-Allow-Origin': isAllowedOrigin(reqOrigin) ? reqOrigin : ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Claude-Key',
      'Vary': 'Origin',
    };

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Health: only yes/no facts, never a value from a secret or a variable.
    if (new URL(req.url).pathname === '/health' && req.method === 'GET') {
      return new Response(JSON.stringify({
        ok: true, version: WORKER_VERSION, backupCodes: true,
        enforce2fa: env.ENFORCE_2FA === '1', blacklistV2: env.BLACKLIST_V2 === '1',
        serviceAccount: !!env.SERVICE_ACCOUNT_JSON, project: !!env.FIREBASE_PROJECT_ID,
      }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }

    if (!env.SERVICE_ACCOUNT_JSON) {
      return new Response(JSON.stringify({ error: 'SERVICE_ACCOUNT_JSON secret not configured' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    if (!env.FIREBASE_PROJECT_ID) {
      return new Response(JSON.stringify({ error: 'FIREBASE_PROJECT_ID not configured' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (path === '/mint-token' && req.method === 'POST') {
        return await handleMintToken(req, env, corsHeaders);
      }
      if (path === '/signup/bootstrap' && req.method === 'POST') {
        return await handleSignupBootstrap(req, env, corsHeaders);
      }
      if (path === '/hash-params' && req.method === 'POST') {
        return await handleHashParams(req, env, corsHeaders);
      }
      if (path === '/blacklist-check' && req.method === 'POST') {
        return await handleBlacklistCheck(req, env, corsHeaders);
      }
      if (path === '/blacklist-add' && req.method === 'POST') {
        return await handleBlacklistAdd(req, env, corsHeaders);
      }
      if (path === '/mass-report-check' && req.method === 'POST') {
        return await handleMassReportCheck(req, env, corsHeaders);
      }
      if (path === '/parent/pending' && req.method === 'POST') {
        return await handleParentPending(req, env, corsHeaders);
      }
      if (path === '/parent/decide' && req.method === 'POST') {
        return await handleParentDecide(req, env, corsHeaders);
      }
      if (path === '/admin/parent-email' && req.method === 'POST') {
        return await handleAdminParentEmail(req, env, corsHeaders);
      }
      if (path === '/passkey-options' && req.method === 'POST') {
        return await handlePasskeyOptions(req, env, corsHeaders);
      }
      if (path === '/send-otp' && req.method === 'POST') {
        return await handleSendOtp(req, env, corsHeaders);
      }
      if (path === '/verify-otp' && req.method === 'POST') {
        return await handleVerifyOtp(req, env, corsHeaders);
      }
      if (path === '/passkey-challenge' && req.method === 'GET') {
        return await handlePasskeyChallenge(req, env, corsHeaders);
      }
      if (path === '/report' && req.method === 'POST') {
        return await handleReport(req, env, corsHeaders);
      }
      if (path === '/giphy' && req.method === 'GET') {
        return await handleGiphy(req, env, corsHeaders);
      }
      if (path === '/csp-report' && req.method === 'POST') {
        return await handleCspReport(req, env, corsHeaders);
      }

      if (path === '/recovery/questions' && req.method === 'POST') {
        return await handleRecoveryQuestions(req, env, corsHeaders);
      }
      if (path === '/number-free' && req.method === 'POST') {
        return await handleNumberFree(req, env, corsHeaders);
      }
      if (path === '/login-lookup' && req.method === 'POST') {
        return await handleLoginLookup(req, env, corsHeaders);
      }
      if (path === '/admin/account-email' && req.method === 'POST') {
        return await handleAdminAccountEmail(req, env, corsHeaders);
      }
      if (path === '/family/child-private' && req.method === 'POST') {
        return await handleChildPrivate(req, env, corsHeaders);
      }
      if (path === '/migrate/email-dob' && req.method === 'POST') {
        return await handleMigrateEmailDob(req, env, corsHeaders);
      }
      if (path === '/migrate/pwd' && req.method === 'POST') {
        return await handleMigratePwd(req, env, corsHeaders);
      }
      if (path === '/security-incident' && req.method === 'POST') {
        return await handleSecurityIncident(req, env, corsHeaders);
      }
      if (path === '/lockdown/start' && req.method === 'POST') {
        return await handleLockdown(req, env, corsHeaders, 'start');
      }
      if (path === '/lockdown/vault' && req.method === 'POST') {
        return await handleLockdown(req, env, corsHeaders, 'vault');
      }
      if (path === '/lockdown/export' && req.method === 'POST') {
        return await handleLockdownExport(req, env, corsHeaders);
      }
      if (path === '/lockdown/release' && req.method === 'POST') {
        return await handleLockdown(req, env, corsHeaders, 'release');
      }

      if (path === '/claude-deploy' && req.method === 'POST') {
        return await handleClaudeDeploy(req, env, corsHeaders);
      }

      // There is deliberately no route that reads or writes the database rules.
      // Edit them in the Firebase console, where Google checks who you are.
      return new Response('Not Found', { status: 404, headers: corsHeaders });

    } catch(e) {
      console.error('Worker error:', e.message);
      return new Response(JSON.stringify({ error: e.message }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }
};

async function handleMintToken(req, env, corsHeaders) {
  let body;
  try { body = await req.json(); } catch (e) {
    return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders);
  }
  const number = body && body.number;
  const password = body && body.password;
  const googleCredential = body && body.googleCredential;
  const passkeyAssertion = body && body.passkeyAssertion;

  const secAnswers = body && body.secAnswers;

  const hasProof = typeof password === 'string' || typeof googleCredential === 'string' ||
    (passkeyAssertion && typeof passkeyAssertion === 'object') ||
    isValidSecAnswers(secAnswers);
  if (!number || !hasProof) {
    return jsonResp({ error: 'Missing number and a recognized proof' }, 400, corsHeaders);
  }

  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);

  // Lockdown: while the site is sealed, nobody but the owner gets a session.
  if (String(number) !== OWNER_NUMBER && await lockdownActive(env, accessToken)) {
    return jsonResp({ error: 'SoCloudyBro is offline for safety. Please try again later.', lockdown: true }, 503, corsHeaders);
  }

  // Per visitor: the lockout below is per account, so it cannot stop one visitor
  // trying a password on many accounts. A slot is taken before the check (atomic,
  // so parallel requests cannot slip past) and handed back when the proof is right,
  // so only failures add up.
  const ip = clientIp(req);
  if (!await takeSlot(env, 'mint_fail_ip', ip, MINT_FAILS_PER_IP, HOUR_MS)) {
    return jsonResp({ error: 'Too many attempts. Try again later.' }, 429, corsHeaders);
  }

  // Server-side rate limiting
  const attemptsUrl = `${dbBaseUrl(env)}/rate_limits/login_attempts/${encodeURIComponent(number)}.json?access_token=${accessToken}`;
  let attempts = null;
  try {
    const attemptsRes = await fetch(attemptsUrl);
    if (attemptsRes.ok) attempts = await attemptsRes.json();
  } catch (e) {}
  const now = Date.now();
  if (attempts && attempts.lockUntil && attempts.lockUntil > now) {
    const waitSec = Math.ceil((attempts.lockUntil - now) / 1000);
    return jsonResp({ error: `Too many attempts. Try again in ${waitSec} second(s).` }, 429, corsHeaders);
  }

  const userUrl = `${dbBaseUrl(env)}/users/${encodeURIComponent(number)}.json?access_token=${accessToken}`;
  const userRes = await fetch(userUrl);
  if (!userRes.ok) {
    return jsonResp({ error: 'Could not look up account' }, 502, corsHeaders);
  }
  const user = await userRes.json();
  if (user && (user.banned || user.deleted)) {
    return jsonResp({ error: 'Account is not available' }, 403, corsHeaders);
  }

  await addPrivatePassword(user, number, env, accessToken);
  await addPrivatePasskeys(user, number, env, accessToken);

  const verified = user ? await verifyMintProof(user, { password, googleCredential, passkeyAssertion, secAnswers }, env) : false;

  if (!verified) {
    await recordMintFailure(attempts, attemptsUrl, user, number, now, env, accessToken);
    return jsonResp({ error: 'Invalid credentials' }, 401, corsHeaders);
  }

  await giveSlotBack(env, 'mint_fail_ip', ip);

  // "Just check": the app asks whether a password is right (re-checks before
  // sensitive actions) and does not want a session. Nothing is issued, so no
  // 2FA is needed. It must NOT reset the failed-attempt counter, or a person who
  // knows the password could use it to get unlimited 2FA-code guesses.
  if (body.checkOnly === true) {
    return jsonResp({ ok: true, checkOnly: true }, 200, corsHeaders);
  }

  // Two-factor check. Runs after the password/Google proof and BEFORE the
  // failed-attempt counter is reset, so wrong codes count against the same
  // limit as wrong passwords. Off unless ENFORCE_2FA is "1", so deploying this
  // does not lock out app versions that don't send a code yet.
  // The reply says whether this request was really checked (twoFa), so an app
  // that has no secret of its own can refuse a sign-in the Worker never checked.
  let twoFaState = 'off';
  // A backup code is always checked when one is sent, even if enforcement is off.
  // The app asks for the check itself (check2fa), so it needs neither the secret nor the trusted-device list.
  if (env.ENFORCE_2FA === '1' || body.check2fa === true || (typeof body.backupCode === 'string' && body.backupCode)) {
    const twoFa = await checkTwoFactor(user, number, body, env, accessToken);
    twoFaState = !twoFa.required ? 'not-required' : (twoFa.via === 'trusted' ? 'trusted' : 'verified');
    if (twoFa.required && !twoFa.ok) {
      if (twoFa.wrongCode) {
        await recordMintFailure(attempts, attemptsUrl, user, number, now, env, accessToken);
        return jsonResp({ error: 'Incorrect code', need2fa: true }, 401, corsHeaders);
      }
      return jsonResp({ error: 'Two-factor code required', need2fa: true }, 403, corsHeaders);
    }
  }

  if (attempts) {
    try { await fetch(attemptsUrl, { method: 'DELETE' }); } catch (e) {}
  }

  const customToken = await mintFirebaseCustomToken(env.SERVICE_ACCOUNT_JSON, 'u' + number, { number: String(number), email: (user.email || '').toLowerCase() });
  return jsonResp({ token: customToken, twoFa: twoFaState }, 200, corsHeaders);
}

// ── Underage sign-up blacklist ──────────────────────────────────────────────
// The browser used to read the whole blacklist (every device ID and IP in it) to
// ask "is this device blocked?". These routes answer only yes or no, and only
// about the caller's own device ID and own IP (from Cloudflare's header, never
// from the request body), so nobody can use them to look up anyone else.
const BLACKLIST_ADD_PER_HOUR = 5;
const BLACKLIST_CHECKS_PER_HOUR = 120;
const MINT_FAILS_PER_IP = 30;
function callerIp(req) { return req.headers.get('CF-Connecting-IP') || null; }
function validDeviceId(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{6,80}$/.test(id); }
async function readBlacklist(env, accessToken) {
  const r = await fetch(`${dbBaseUrl(env)}/blacklist.json?access_token=${accessToken}`);
  if (!r.ok) throw new Error('blacklist read failed');
  const raw = await r.json();
  const list = (Array.isArray(raw) ? raw : Object.values(raw || {})).filter(Boolean);
  // Optional retention: with BLACKLIST_TTL_DAYS set, entries older than that are
  // ignored and deleted. Unset (the default) keeps entries forever, as before.
  // Older entries with no blockedAt date can't be aged and are kept.
  // A length chosen for one ban wins over that default: `permanent: true` never
  // expires, and `expiresAt` (ms) is that ban's own end date.
  const days = Number(env.BLACKLIST_TTL_DAYS);
  const cutoff = days > 0 ? Date.now() - days * 86400000 : 0;
  const nowR = Date.now();
  const live = [];
  for (const b of list) {
    const gone = b.permanent === true ? false
      : (typeof b.expiresAt === 'number' && b.expiresAt > 0) ? nowR > b.expiresAt
      : !!(cutoff && b.blockedAt && b.blockedAt < cutoff);
    if (gone) {
      if (validDeviceId(b.deviceId)) { try { await fetch(`${dbBaseUrl(env)}/blacklist/${b.deviceId}.json?access_token=${accessToken}`, { method: 'DELETE' }); } catch (e) {} }
    } else live.push(b);
  }
  return live;
}
// ── Blacklist v2 (experimental; off unless BLACKLIST_V2 is "1") ─────────────
// Off: behaviour is exactly as before (device ID or IP match, no IP expiry).
// On: a ban matches by (1) device ID, (2) a hashed email, or (3) the IP, but the
// IP only counts for BLACKLIST_IP_DAYS (default 7) AND only when a coarse
// browser clue also matches, so other people on the same network are let through.
// Only hashes are stored: never the raw email, and the clue is a short hash of a
// coarse browser summary. Both are deleted with the entry.
const BLACKLIST_IP_DAYS_DEFAULT = 7;
const v2On = env => env.BLACKLIST_V2 === '1';
const ipDays = env => (Number(env.BLACKLIST_IP_DAYS) > 0 ? Number(env.BLACKLIST_IP_DAYS) : BLACKLIST_IP_DAYS_DEFAULT);
function cleanEmail(e) { e = typeof e === 'string' ? e.trim().toLowerCase() : ''; return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null; }
async function emailHashOf(email) { const e = cleanEmail(email); return e ? (await sha256Hex('scb-bl-email:' + e)).slice(0, 32) : null; }
// Coarse on purpose: browser family and OS (versions stripped), language, screen size.
async function clueOf(req, body) {
  const ua = (req.headers.get('User-Agent') || '').replace(/[\d._]+/g, '').slice(0, 200);
  const lang = typeof body.lang === 'string' ? body.lang.slice(0, 20) : '';
  const scr = typeof body.screen === 'string' && /^\d{2,5}x\d{2,5}$/.test(body.screen) ? body.screen : '';
  return (await sha256Hex('scb-bl-clue:' + ua + '|' + lang + '|' + scr)).slice(0, 16);
}
function entryBlocks(b, who, env, now) {
  if (b.deviceId === who.deviceId) return true;
  if (!v2On(env)) return !!(who.ip && b.ip === who.ip);
  if (b.emailHash && who.emailHash && b.emailHash === who.emailHash) return true;
  if (who.ip && b.ip === who.ip) {
    const until = b.ipUntil || (b.blockedAt ? b.blockedAt + ipDays(env) * 86400000 : 0);
    if (!until || now > until) return false;
    // No clue on either side (older entry, or a browser that sent none): cannot be told apart, so the short IP ban applies.
    return !b.clue || !who.clue || b.clue === who.clue;
  }
  return false;
}
async function handleBlacklistCheck(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const deviceId = body && body.deviceId;
  if (!validDeviceId(deviceId)) return jsonResp({ error: 'Missing deviceId' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  // Each check reads the whole ban list, so one visitor gets a limited number.
  // This limiter lets the check through if it cannot keep count.
  if (!(await allowPerHour(env, accessToken, 'blacklist_check', callerIp(req), BLACKLIST_CHECKS_PER_HOUR))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  let list; try { list = await readBlacklist(env, accessToken); } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  const who = { deviceId, ip: callerIp(req) };
  if (v2On(env)) { who.emailHash = await emailHashOf(body.email); who.clue = await clueOf(req, body); }
  const now = Date.now();
  return jsonResp({ blocked: list.some(b => entryBlocks(b, who, env, now)) }, 200, corsHeaders);
}
async function handleBlacklistAdd(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const deviceId = body && body.deviceId;
  if (!validDeviceId(deviceId)) return jsonResp({ error: 'Missing deviceId' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const ip = callerIp(req);
  // A few additions per hour per IP, so this can't be used to fill the list.
  if (ip) {
    const key = (await sha256Hex(ip)).slice(0, 32);
    const url = `${dbBaseUrl(env)}/rate_limits/blacklist_add/${key}.json?access_token=${accessToken}`;
    let rl = null; try { const r = await fetch(url); if (r.ok) rl = await r.json(); } catch (e) {}
    const now = Date.now();
    const fresh = rl && rl.windowStart && now - rl.windowStart < 3600000;
    if (fresh && rl.count >= BLACKLIST_ADD_PER_HOUR) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
    try { await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fresh ? { windowStart: rl.windowStart, count: rl.count + 1 } : { windowStart: now, count: 1 }) }); } catch (e) {}
  }
  let list; try { list = await readBlacklist(env, accessToken); } catch (e) { return jsonResp({ error: 'Could not save' }, 502, corsHeaders); }
  const nowAdd = Date.now();
  const entry = { deviceId, ip: ip || null, reason: 'underage_signup', blockedAt: nowAdd };
  // Length of a new ban: the owner's setting (admin_site/ban_settings/defaultDays, 0 = permanent).
  // Unset means no length of its own, so BLACKLIST_TTL_DAYS (or never) applies as before.
  try {
    const sr = await fetch(`${dbBaseUrl(env)}/admin_site/ban_settings/defaultDays.json?access_token=${accessToken}`);
    if (sr.ok) { const d = await sr.json(); if (d === 0) entry.permanent = true; else if (typeof d === 'number' && d > 0 && d <= 3650) entry.expiresAt = nowAdd + Math.round(d) * 86400000; }
  } catch (e) {}
  if (v2On(env)) {
    entry.ipUntil = nowAdd + ipDays(env) * 86400000;
    entry.clue = await clueOf(req, body);
    const eh = await emailHashOf(body.email); if (eh) entry.emailHash = eh;
  }
  if (!list.some(b => b.deviceId === deviceId || (!v2On(env) && ip && b.ip === ip))) {
    const put = await fetch(`${dbBaseUrl(env)}/blacklist/${deviceId}.json?access_token=${accessToken}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry)
    });
    if (!put.ok) return jsonResp({ error: 'Could not save' }, 502, corsHeaders);
  }
  return jsonResp({ ok: true }, 200, corsHeaders);
}

// ── Parent approval ─────────────────────────────────────────────────────────
// A parent used to find their child's pending account by downloading every
// account and matching `parentEmail` in the browser. The parent email now lives
// in the owner-only area, so the Worker does the matching and records the
// decision. Each route checks the caller's own sign-in token first.
let _fbJwksCache = null, _fbJwksAt = 0;
async function getFirebaseJwks() {
  if (_fbJwksCache && Date.now() - _fbJwksAt < JWKS_TTL_MS) return _fbJwksCache;
  const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  if (!res.ok) throw new Error('Could not fetch signing keys (' + res.status + ')');
  _fbJwksCache = await res.json(); _fbJwksAt = Date.now();
  return _fbJwksCache;
}
// Verifies a Firebase sign-in token from this project and returns its claims.
// Only a real account session counts: anonymous sessions are refused.
async function verifyFirebaseIdToken(token, env) {
  if (typeof token !== 'string') throw new Error('Missing token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed token');
  const [h, p, sig] = parts;
  const header = JSON.parse(base64urlDecodeToString(h));
  const claims = JSON.parse(base64urlDecodeToString(p));
  if (header.alg !== 'RS256') throw new Error('Unexpected algorithm');
  const jwk = (await getFirebaseJwks()).keys.find(k => k.kid === header.kid);
  if (!jwk) throw new Error('No matching key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, base64urlDecodeToBuffer(sig), new TextEncoder().encode(h + '.' + p));
  if (!valid) throw new Error('Invalid signature');
  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== 'number' || claims.exp < now) throw new Error('Token expired');
  if (typeof claims.iat !== 'number' || claims.iat > now + 60) throw new Error('Token issued in the future');
  if (claims.iss !== 'https://securetoken.google.com/' + env.FIREBASE_PROJECT_ID || claims.aud !== env.FIREBASE_PROJECT_ID) throw new Error('Token is for another project');
  if (!claims.firebase || claims.firebase.sign_in_provider !== 'custom' || typeof claims.number !== 'string' || !claims.number) throw new Error('Not an account session');
  return claims;
}
async function readJson(env, accessToken, path) {
  const r = await fetch(`${dbBaseUrl(env)}/${path}.json?access_token=${accessToken}`);
  if (!r.ok) throw new Error('read failed: ' + path);
  return r.json();
}
function usersFromRaw(raw) {
  if (!raw) return [];
  const list = raw.users !== undefined ? raw.users : raw;
  return (Array.isArray(list) ? list : Object.values(list || {})).filter(u => u && typeof u === 'object' && u.number != null);
}
function parentEmailFor(user, priv) { return String((user && user.parentEmail) || (priv && priv.parentEmail) || '').trim().toLowerCase(); }
async function parentCaller(req, env, corsHeaders, accessToken) {
  let body; try { body = await req.json(); } catch (e) { return { err: jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders) }; }
  let claims; try { claims = await verifyFirebaseIdToken(body && body.idToken, env); } catch (e) { return { err: jsonResp({ error: 'Sign in again' }, 401, corsHeaders) }; }
  if (!(await allowPerHour(env, accessToken, 'parent_routes', callerIp(req), 60))) return { err: jsonResp({ error: 'Too many requests' }, 429, corsHeaders) };
  return { body, claims, email: String(claims.email || '').trim().toLowerCase() };
}
async function handleParentPending(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (!c.email) return jsonResp({ children: [] }, 200, corsHeaders);
  let users, privs;
  try { users = usersFromRaw(await readJson(env, accessToken, 'users')); privs = (await readJson(env, accessToken, 'users_private')) || {}; }
  catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  const children = users
    .filter(u => String(u.number) !== c.claims.number && u.parentalConsentStatus === 'pending' && parentEmailFor(u, privs[u.number]) === c.email)
    .map(u => ({ number: u.number, name: u.name || '', birthdate: u.birthdate || '' }));
  return jsonResp({ children }, 200, corsHeaders);
}
async function handleParentDecide(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const child = Number(c.body.childNumber), decision = c.body.decision;
  if (!Number.isInteger(child) || child < 1 || (decision !== 'approved' && decision !== 'denied')) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  if (!c.email) return jsonResp({ error: 'Not the registered parent' }, 403, corsHeaders);
  let user, priv;
  try { user = await readJson(env, accessToken, `users/${child}`); priv = await readJson(env, accessToken, `users_private/${child}`); }
  catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  if (!user || parentEmailFor(user, priv) !== c.email) return jsonResp({ error: 'Not the registered parent' }, 403, corsHeaders);
  // Only a decision still waiting can be made here, so an approval can't be
  // flipped later by someone who still knows the parent email.
  if (user.parentalConsentStatus !== 'pending') return jsonResp({ error: 'Already decided' }, 409, corsHeaders);
  const put = (field, value) => fetch(`${dbBaseUrl(env)}/users/${child}/${field}.json?access_token=${accessToken}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  if (decision === 'approved') { const r1 = await put('parentNumber', Number(c.claims.number)); if (!r1.ok) return jsonResp({ error: 'Could not save' }, 502, corsHeaders); }
  const r2 = await put('parentalConsentStatus', decision);
  if (!r2.ok) return jsonResp({ error: 'Could not save' }, 502, corsHeaders);
  return jsonResp({ ok: true }, 200, corsHeaders);
}
// For the admin screen, which used to read the parent email off the account.
async function handleAdminParentEmail(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== '2015') return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  const n = Number(c.body.number);
  if (!Number.isInteger(n) || n < 1) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  try {
    const user = await readJson(env, accessToken, `users/${n}`);
    const priv = await readJson(env, accessToken, `users_private/${n}`);
    return jsonResp({ parentEmail: parentEmailFor(user, priv) }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
}

// ── Mass-report detection ───────────────────────────────────────────────────
// If one account is reported by several DIFFERENT people within an hour, an
// entry goes into the admin spam queue. This used to run in each reporter's
// browser against that browser's own cache of reports (so it rarely saw anyone
// else's), and needed every user to be able to read every report. Here it runs
// against the real reports, and the browser reads none of them.
const MASS_REPORT_WINDOW_MS = 60 * 60 * 1000;
const MASS_REPORT_THRESHOLD = 3;
const MASS_REPORT_CHECKS_PER_HOUR = 30;
async function allowPerHour(env, accessToken, bucket, ip, limit) {
  if (!ip) return true;
  const key = (await sha256Hex(ip)).slice(0, 32);
  const url = `${dbBaseUrl(env)}/rate_limits/${bucket}/${key}.json?access_token=${accessToken}`;
  let rl = null; try { const r = await fetch(url); if (r.ok) rl = await r.json(); } catch (e) {}
  const now = Date.now();
  const fresh = rl && rl.windowStart && now - rl.windowStart < 3600000;
  if (fresh && rl.count >= limit) return false;
  try { await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fresh ? { windowStart: rl.windowStart, count: rl.count + 1 } : { windowStart: now, count: 1 }) }); } catch (e) {}
  return true;
}
async function handleMassReportCheck(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const reported = Number(body && body.reportedNumber);
  if (!Number.isInteger(reported) || reported < 1 || reported > 999999999) return jsonResp({ error: 'Missing reportedNumber' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (!(await allowPerHour(env, accessToken, 'mass_report_check', callerIp(req), MASS_REPORT_CHECKS_PER_HOUR))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  let reports;
  try {
    const r = await fetch(`${dbBaseUrl(env)}/reports.json?access_token=${accessToken}`);
    if (!r.ok) throw new Error('read failed');
    const raw = await r.json();
    reports = (Array.isArray(raw) ? raw : Object.values(raw || {})).filter(Boolean);
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  const now = Date.now(), cutoff = now - MASS_REPORT_WINDOW_MS;
  const recent = reports.filter(x => Number(x.reportedNumber) === reported && x.time > cutoff);
  const count = new Set(recent.map(x => x.reporterNumber)).size;
  if (count < MASS_REPORT_THRESHOLD) return jsonResp({ flagged: false }, 200, corsHeaders);
  // Don't add another flag if an unresolved one from this window already exists.
  try {
    const f = await fetch(`${dbBaseUrl(env)}/spam_flags.json?access_token=${accessToken}&orderBy=%22number%22&equalTo=${reported}`);
    if (f.ok) {
      const flags = Object.values((await f.json()) || {});
      if (flags.some(v => v && v.type === 'mass_reported' && !v.resolved && v.at > cutoff)) return jsonResp({ flagged: false }, 200, corsHeaders);
    }
  } catch (e) {}
  const name = (recent[recent.length - 1] && recent[recent.length - 1].reportedName) || '';
  const post = await fetch(`${dbBaseUrl(env)}/spam_flags.json?access_token=${accessToken}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ number: reported, name, type: 'mass_reported', reportCount: count, at: now, resolved: false })
  });
  if (!post.ok) return jsonResp({ error: 'Could not save' }, 502, corsHeaders);
  return jsonResp({ flagged: true }, 200, corsHeaders);
}

// ── Passkeys kept in the owner-only area ────────────────────────────────────
// A passkey entry is a credential id plus a public key. With them moved off the
// shared account record, the Worker reads them itself: `addPrivatePasskeys`
// fills them in for verification (never written back), and /passkey-options
// hands the sign-in screen just the credential ids it needs to ask the device.
async function addPrivatePasskeys(user, number, env, accessToken) {
  if (!user || (Array.isArray(user.passkeys) && user.passkeys.length)) return;
  try {
    const r = await fetch(`${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/passkeys.json?access_token=${accessToken}`);
    if (!r.ok) return;
    const raw = await r.json();
    const list = Array.isArray(raw) ? raw : Object.values(raw || {});
    if (list.length) user.passkeys = list.filter(Boolean);
  } catch (e) {}
}
async function handlePasskeyOptions(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const number = Number(body && body.number);
  if (!Number.isInteger(number) || number < 1 || number > 999999999) return jsonResp({ error: 'Missing number' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (!(await allowPerHour(env, accessToken, 'passkey_options', callerIp(req), 60))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  let user;
  try {
    const r = await fetch(`${dbBaseUrl(env)}/users/${number}.json?access_token=${accessToken}`);
    if (!r.ok) throw new Error('read failed');
    user = await r.json();
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  // Same answer for "no such account", "closed account" and "no passkeys".
  if (!user || user.banned || user.deleted) return jsonResp({ credentialIds: [] }, 200, corsHeaders);
  await addPrivatePasskeys(user, number, env, accessToken);
  const list = Array.isArray(user.passkeys) ? user.passkeys : Object.values(user.passkeys || {});
  return jsonResp({ credentialIds: list.filter(p => p && typeof p.id === 'string').map(p => p.id) }, 200, corsHeaders);
}

// Counts a failed sign-in against the account and locks it after too many.
async function recordMintFailure(attempts, attemptsUrl, user, number, now, env, accessToken) {
  const count = (attempts && attempts.count || 0) + 1;
  const MAX_ATTEMPTS = 5, LOCKOUT_MS = 5 * 60 * 1000;
  const justLockedOut = count >= MAX_ATTEMPTS;
  const next = justLockedOut ? { count: 0, lockUntil: now + LOCKOUT_MS } : { count, lockUntil: null };
  try {
    await fetch(attemptsUrl, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
  } catch (e) {}
  if (justLockedOut && user) {
    try {
      await fetch(`${dbBaseUrl(env)}/users/${encodeURIComponent(number)}/lastLockoutAt.json?access_token=${accessToken}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(now) });
    } catch (e) {}
  }
}

// ── Two-factor codes ────────────────────────────────────────────────────────
function base32DecodeBytes(str) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  str = String(str || '').replace(/=+$/, '').toUpperCase();
  let bits = '';
  for (const c of str) { const i = alphabet.indexOf(c); if (i !== -1) bits += i.toString(2).padStart(5, '0'); }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.substr(i, 8), 2));
  return new Uint8Array(bytes);
}
async function totpCodeAt(secretB32, step) {
  const key = await crypto.subtle.importKey('raw', base32DecodeBytes(secretB32), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const counter = new ArrayBuffer(8);
  const view = new DataView(counter);
  view.setUint32(4, step >>> 0);
  view.setUint32(0, Math.floor(step / 0x100000000));
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
  const o = h[h.length - 1] & 0xf;
  const code = (((h[o] & 0x7f) << 24) | ((h[o + 1] & 0xff) << 16) | ((h[o + 2] & 0xff) << 8) | (h[o + 3] & 0xff)) % 1000000;
  return code.toString().padStart(6, '0');
}
// Returns the 30-second step the code belongs to (this one or a neighbour), or null.
async function totpMatchStep(secretB32, code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const step = Math.floor(Date.now() / 1000 / 30);
  let matched = null;
  for (const drift of [0, -1, 1]) { if ((await totpCodeAt(secretB32, step + drift)) === code) matched = step + drift; }
  return matched;
}
async function verifyTotpCode(secretB32, code) { return (await totpMatchStep(secretB32, code)) !== null; }
// Password, Google and security-question-recovery sign-ins all need a code on a
// device that is not trusted - a passkey is already a hardware-backed second
// factor, so it alone is exempt. (Fixed Dec 22 2026: security-question recovery
// used to be exempt too, so anyone who knew or guessed the two answers could mint
// a full session on an account that had 2FA turned on, with no code at all.)
// Returns {required, ok, wrongCode}.
async function checkTwoFactor(user, number, body, env, accessToken) {
  const usesPasskey = body.passkeyAssertion && typeof body.passkeyAssertion === 'object';
  if (!user || !user.totpEnabled || usesPasskey) return { required: false, ok: true };
  // A backup code (made when 2FA was turned on) stands in for the authenticator
  // app. Each one works once: it is looked up by its hash and deleted.
  if (typeof body.backupCode === 'string' && body.backupCode) {
    const norm = body.backupCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (norm.length !== 8) return { required: true, ok: false, wrongCode: true, via: 'backup' };
    const hash = await sha256Hex('scb-backup:' + number + ':' + norm);
    const codeUrl = `${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/backupCodes/${hash}.json?access_token=${accessToken}`;
    let found = false, etag = null;
    try {
      const r = await fetch(codeUrl, { headers: { 'X-Firebase-ETag': 'true' } });
      if (r.ok) { found = (await r.json()) === true; etag = r.headers.get('ETag'); }
    } catch (e) {}
    if (!found) return { required: true, ok: false, wrongCode: true, via: 'backup' };
    // Delete only if nobody else used it in the meantime (the ETag guards a race).
    try {
      const d = await fetch(codeUrl, { method: 'DELETE', headers: etag ? { 'if-match': etag } : {} });
      if (!d.ok) return { required: true, ok: false, wrongCode: true, via: 'backup' };
    } catch (e) { return { required: true, ok: false, wrongCode: true, via: 'backup' }; }
    return { required: true, ok: true, via: 'backup' };
  }
  let secret = user.totpSecret;
  if (!secret) {
    try {
      const r = await fetch(`${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/totpSecret.json?access_token=${accessToken}`);
      if (r.ok) secret = await r.json();
    } catch (e) {}
  }
  if (!secret || typeof secret !== 'string') return { required: false, ok: true };
  const token = body.trustedDeviceToken;
  // A code the person typed is checked even on a trusted device: the app asks for one after an unusual sign-in.
  if (!(body.check2fa === true && body.totpCode) && typeof token === 'string' && token && Array.isArray(user.trustedDevices)) {
    const hash = await sha256Hex(token);
    if (user.trustedDevices.some(d => d && d.hash === hash && d.expiresAt > Date.now())) return { required: true, ok: true, via: 'trusted' };
  }
  if (typeof body.totpCode !== 'string' || !body.totpCode) return { required: true, ok: false, wrongCode: false };
  // A code works once: remember the newest step used and refuse that step or
  // any older one, so a code that was seen (over a shoulder, in a log) is useless.
  const step = await totpMatchStep(secret, body.totpCode);
  const stepUrl = `${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/totpLastStep.json?access_token=${accessToken}`;
  let last = -1;
  try { const r = await fetch(stepUrl); if (r.ok) { const v = await r.json(); if (typeof v === 'number') last = v; } } catch (e) {}
  const ok = step !== null && step > last;
  if (ok) { try { await fetch(stepUrl, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(step) }); } catch (e) {} }
  return { required: true, ok, wrongCode: !ok, via: 'code' };
}

// The account record can only be written by its owner or an admin, so what it
// holds always wins. users_private is a fallback for one thing: the password of
// accounts created since passwords stopped being copied to the account record.
// It never overrides, and never supplies any other proof.
async function addPrivatePassword(user, number, env, accessToken) {
  if (!user || user.pwd) return;
  try {
    // Accounts made since passwords stopped being copied to the account record keep it only in
    // users_private. An older account is trusted there only after the migration (owner command
    // `migrate pwd`) has put its marker in `migration/pwd_moved`, which no client can write.
    // Without that, a hash planted in users_private for an old number would let anyone sign in as it.
    let allowed = user.createdAt >= PRIVATE_PASSWORDS_SINCE;
    if (!allowed) {
      const mr = await fetch(`${dbBaseUrl(env)}/migration/pwd_moved/${encodeURIComponent(number)}.json?access_token=${accessToken}`);
      allowed = mr.ok && (await mr.json()) === true;
    }
    if (!allowed) return;
    const privUrl = `${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/pwd.json?access_token=${accessToken}`;
    const privRes = await fetch(privUrl);
    if (privRes.ok) {
      const pwd = await privRes.json();
      if (typeof pwd === 'string') user.pwd = pwd;
    }
  } catch (e) {
    // No password to check against: the sign-in is refused.
  }
}

// POST /signup/bootstrap {number, pwdHash} — creates a brand-new account's
// bootstrap record (users/<n> + its private password hash) with the Worker's
// own admin access, so the still-anonymous client never needs to write them
// directly. The old direct client write relied on a database rule exception
// with no identity or recency check (`!data.exists()`), so anyone could
// squat any free number ahead of its real owner, at any time, with no race
// needed at all (found Dec 21 2026). The ETag on the users/<n> read makes
// the create atomic — if another request claims the number first, this one
// gets 409 instead of silently overwriting it.
async function handleSignupBootstrap(req, env, corsHeaders) {
  let body;
  try { body = await req.json(); } catch (e) {
    return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders);
  }
  const number = body && body.number;
  const pwdHash = body && body.pwdHash;
  if (!number || typeof pwdHash !== 'string' || !pwdHash) {
    return jsonResp({ error: 'Missing number and pwdHash' }, 400, corsHeaders);
  }
  if (!/^\d{4,5}$/.test(String(number)) || Number(number) < 1000 || String(number) === OWNER_NUMBER) {
    return jsonResp({ error: 'That number is not available.' }, 409, corsHeaders);
  }
  // Without a limit, one address could claim free numbers in bulk.
  if (!await takeSlot(env, 'signup_ip', clientIp(req), 10, HOUR_MS)) {
    return jsonResp({ error: 'Too many sign-ups. Try again later.' }, 429, corsHeaders);
  }
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (await lockdownActive(env, accessToken)) {
    return jsonResp({ error: 'SoCloudyBro is offline for safety. Please try again later.', lockdown: true }, 503, corsHeaders);
  }
  const reserved = await readJson(env, accessToken, 'admin_site/reserved_numbers');
  if (Object.values(reserved || {}).map(Number).includes(Number(number))) {
    return jsonResp({ error: 'That number is reserved.' }, 409, corsHeaders);
  }
  // One account per email and per Google account, checked here so the app need not download the account list.
  const email = String(body.email || '').trim().toLowerCase().slice(0, 254), googleSub = String(body.googleSub || '').slice(0, 64);
  if (email || googleSub) {
    const all = usersFromRaw(await readJson(env, accessToken, 'users'));
    const privs = email ? Object.values((await readJson(env, accessToken, 'users_private')) || {}) : [];
    if (email && all.concat(privs).some(u => u && String(u.email || '').trim().toLowerCase() === email)) return jsonResp({ error: 'That email already has an account.', reason: 'email' }, 409, corsHeaders);
    if (googleSub && all.some(u => u && u.googleSub === googleSub)) return jsonResp({ error: 'That Google account is already linked.', reason: 'google' }, 409, corsHeaders);
  }
  const userUrl = `${dbBaseUrl(env)}/users/${encodeURIComponent(number)}.json?access_token=${accessToken}`;
  const read = await fetch(userUrl, { headers: { 'X-Firebase-ETag': 'true' } });
  if (!read.ok) return jsonResp({ error: 'Could not check that number' }, 502, corsHeaders);
  const existing = await read.json();
  const etag = read.headers.get('ETag');
  if (existing || !etag) {
    return jsonResp({ error: 'That number is already in use.' }, 409, corsHeaders);
  }
  const createdAt = Date.now();
  const write = await fetch(userUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'if-match': etag },
    body: JSON.stringify({ number: Number(number), createdAt })
  });
  if (!write.ok) {
    // 412: someone else claimed the number between our read and this write.
    return jsonResp({ error: 'That number is already in use.' }, write.status === 412 ? 409 : 502, corsHeaders);
  }
  const pwdUrl = `${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/pwd.json?access_token=${accessToken}`;
  const pwdWrite = await fetch(pwdUrl, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pwdHash)
  });
  if (!pwdWrite.ok) {
    // Roll back the claim rather than leave a number permanently stuck
    // half-created with no password anyone can ever sign in with.
    await fetch(userUrl, { method: 'DELETE' }).catch(()=>{});
    return jsonResp({ error: 'Could not finish sign-up. Please try again.' }, 502, corsHeaders);
  }
  return jsonResp({ ok: true, createdAt }, 200, corsHeaders);
}

// POST /hash-params {number} — the salt and iteration count the device needs to
// stretch a password or security answer saved in the v3 format. Never returns a
// hash. null means "send it as typed" (older format, or nothing saved).
async function handleHashParams(req, env, corsHeaders) {
  let body;
  try { body = await req.json(); } catch (e) {
    return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders);
  }
  const number = String(body && body.number);
  if (!/^\d{1,9}$/.test(number)) return jsonResp({ error: 'Missing number' }, 400, corsHeaders);
  if (!await takeSlot(env, 'params_ip', clientIp(req), 120, HOUR_MS)) {
    return jsonResp({ error: 'Too many attempts. Try again later.' }, 429, corsHeaders);
  }
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const userRes = await fetch(`${dbBaseUrl(env)}/users/${number}.json?access_token=${accessToken}`);
  if (!userRes.ok) return jsonResp({ error: 'Could not look up account' }, 502, corsHeaders);
  const user = await userRes.json();
  await addPrivatePassword(user, number, env, accessToken);
  const questions = user && Array.isArray(user.secQuestions) ? user.secQuestions : [];
  return jsonResp({
    password: hashParams(user && user.pwd),
    secAnswers: [0, 1].map(i => hashParams(questions[i] && questions[i].hash)),
  }, 200, corsHeaders);
}
function hashParams(stored) {
  if (typeof stored !== 'string') return null;
  const parts = stored.trim().split('$');
  if (parts.length !== 4 || parts[0] !== 'v3') return null;
  return { iterations: parseInt(parts[1], 10), salt: parts[2] };
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// POST /report — proxies Web3Forms submissions server-side so the
// WEB3FORMS_ACCESS_KEY secret never appears in client HTML. Accepts only a
// known field allowlist to prevent open relay abuse. Add WEB3FORMS_ACCESS_KEY
// as a Worker secret in the Cloudflare dashboard.
async function handleReport(req, env, corsHeaders) {
  if (!env.WEB3FORMS_ACCESS_KEY) {
    return jsonResp({ error: 'Report endpoint not configured — WEB3FORMS_ACCESS_KEY secret missing' }, 500, corsHeaders);
  }
  let body;
  try { body = await req.json(); } catch (e) {
    return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders);
  }
  if (!await takeSlot(env, 'report_ip', clientIp(req), 10, HOUR_MS)) {
    return jsonResp({ error: 'Too many reports. Try again later.' }, 429, corsHeaders);
  }
  const ALLOWED_FIELDS = ['subject','message','from_name','name','email','reportedNumber','reporterNumber','reportType','botcheck',
    'total_users','active_week','new_week','messages_week','reports_open','top_reports','time'];
  const fields = {};
  for (const k of ALLOWED_FIELDS) {
    if (body[k] !== undefined) fields[k] = String(body[k]).slice(0, 4000);
  }
  const payload = { access_key: env.WEB3FORMS_ACCESS_KEY, ...fields };
  let r;
  try {
    r = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (e) {
    return jsonResp({ error: 'Could not reach report service' }, 502, corsHeaders);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.success) return jsonResp({ error: data.message || 'Submission failed' }, 502, corsHeaders);
  return jsonResp({ ok: true }, 200, corsHeaders);
}

// GET /giphy?endpoint=trending|search&q=<query>&limit=<n>&rating=g
// Proxies Giphy API requests server-side so the GIPHY_KEY secret never
// appears in client HTML. Add GIPHY_KEY as a Worker secret (plain var is fine
// too — it's not sensitive enough to warrant encryption, but keeping it
// server-side prevents abuse via key scraping). Enforces rating=g always.
async function handleGiphy(req, env, corsHeaders) {
  if (!await takeSlot(env, 'giphy_ip', clientIp(req), 120, HOUR_MS)) {
    return jsonResp({ error: 'Too many requests. Try again later.' }, 429, corsHeaders);
  }
  if (!env.GIPHY_KEY) {
    return jsonResp({ error: 'Giphy not configured' }, 500, corsHeaders);
  }
  const url = new URL(req.url);
  const endpoint = url.searchParams.get('endpoint') === 'search' ? 'search' : 'trending';
  const q = (url.searchParams.get('q') || '').slice(0, 200);
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '12', 10) || 12, 50);
  const giphyUrl = new URL(`https://api.giphy.com/v1/gifs/${endpoint}`);
  giphyUrl.searchParams.set('api_key', env.GIPHY_KEY);
  giphyUrl.searchParams.set('limit', String(limit));
  giphyUrl.searchParams.set('rating', 'g');
  if (endpoint === 'search' && q) giphyUrl.searchParams.set('q', q);
  let r;
  try { r = await fetch(giphyUrl.toString()); } catch (e) {
    return jsonResp({ error: 'Could not reach Giphy' }, 502, corsHeaders);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) return jsonResp({ error: 'Giphy error' }, 502, corsHeaders);
  return jsonResp(data, 200, corsHeaders);
}

// POST /csp-report — receives Content-Security-Policy violation reports from
// browsers and logs them to the Firebase errors node for admin review.
async function handleCspReport(req, env, corsHeaders) {
  // Anyone can call this, so cap both the size and how often it writes.
  // Rejected reports still get a 204: browsers ignore the answer anyway.
  let body;
  try {
    const text = await req.text();
    if (text.length > MAX_CSP_REPORT_CHARS) return new Response(null, { status: 204, headers: corsHeaders });
    body = JSON.parse(text);
  } catch (e) { return new Response(null, { status: 204, headers: corsHeaders }); }
  if (!body || !await takeSlot(env, 'csp_ip', clientIp(req), 20, HOUR_MS)) {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  const report = body['csp-report'] || body;
  if (env.SERVICE_ACCOUNT_JSON && env.FIREBASE_PROJECT_ID) {
    try {
      const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
      const entry = { type: 'csp-violation', at: Date.now(), report };
      await fetch(`${dbBaseUrl(env)}/errors.json?access_token=${accessToken}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry)
      });
    } catch (e) { /* best-effort */ }
  }
  return new Response(null, { status: 204, headers: corsHeaders });
}

// Constant-time string compare: hash both sides, then XOR the digests.
async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  const xa = new Uint8Array(x), ya = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < xa.length; i++) d |= xa[i] ^ ya[i];
  return d === 0;
}

// POST /claude-deploy — secure endpoint for Claude to push a live HTML update
// directly to Firebase RTDB without a Vercel redeploy. Protected by the
// Claude_RemoteAccessKey secret.
async function handleClaudeDeploy(req, env, corsHeaders) {
  const key = req.headers.get('X-Claude-Key');
  if (!key || !env.Claude_RemoteAccessKey || !(await safeEqual(key, env.Claude_RemoteAccessKey))) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
  if (!env.SERVICE_ACCOUNT_JSON) {
    return new Response(JSON.stringify({ error: 'No service account configured' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
  let body;
  try {
    if (req.headers.get('Content-Encoding') === 'gzip') {
      const ds = new DecompressionStream('gzip');
      const text = await new Response(req.body.pipeThrough(ds)).text();
      body = JSON.parse(text);
    } else {
      body = await req.json();
    }
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
  const { html, version, note } = body;
  if (typeof html !== 'string' || html.length < 1000) {
    return new Response(JSON.stringify({ error: 'Missing or too-short html field' }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
  if (!html.startsWith('<!DOCTYPE html') || !html.includes('SoCloudyBro')) {
    return new Response(JSON.stringify({ error: 'html does not look like the SoCloudyBro app' }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
  const ver = typeof version === 'number' ? version : Date.now();
  try {
    const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
    const payload = { html, version: ver, note: note || '', updated_at: Date.now() };
    // PATCH, never PUT: admin_site also holds reserved numbers, feature flags and
    // the audit log, which a PUT would erase on every deploy.
    const r = await fetch(`${dbBaseUrl(env)}/admin_site.json?access_token=${accessToken}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!r.ok) {
      const txt = await r.text();
      throw new Error(`Firebase write failed (${r.status}): ${txt}`);
    }
    return new Response(JSON.stringify({ ok: true, version: ver }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}

async function verifyMintProof(user, { password, googleCredential, passkeyAssertion, secAnswers }, env) {
  try {
    if (typeof googleCredential === 'string' && googleCredential) {
      if (!user.googleSub) return false;
      const claims = await verifyGoogleIdToken(googleCredential);
      return claims.sub === user.googleSub;
    } else if (passkeyAssertion && typeof passkeyAssertion === 'object') {
      return await verifyPasskeyAssertionServer(passkeyAssertion, user, env);
    } else if (isValidSecAnswers(secAnswers)) {
      if (!Array.isArray(user.secQuestions) || user.secQuestions.length !== 2) return false;
      const ok1 = await verifyPasswordHash(normalizeSecAnswer(secAnswers[0]), user.secQuestions[0].hash);
      const ok2 = await verifyPasswordHash(normalizeSecAnswer(secAnswers[1]), user.secQuestions[1].hash);
      return ok1 && ok2;
    } else {
      if (!user.pwd || typeof password !== 'string') return false;
      return await verifyPasswordHash(password, user.pwd);
    }
  } catch (e) {
    return false;
  }
}
function isValidSecAnswers(a) {
  return Array.isArray(a) && a.length === 2 && a.every(x => typeof x === 'string' && x.length > 0 && x.length <= 200);
}
function normalizeSecAnswer(a) {
  return String(a || '').trim().toLowerCase();
}

const OTP_TTL_MS = 10 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function handleSendOtp(req, env, corsHeaders) {
  const missing = ['EMAILJS_SERVICE_ID', 'EMAILJS_TEMPLATE_ID', 'EMAILJS_PUBLIC_KEY', 'EMAILJS_PRIVATE_KEY'].filter(k => !env[k]);
  if (missing.length) {
    return jsonResp({ error: 'Email sending is not configured (' + missing.join(', ') + ' missing)' }, 500, corsHeaders);
  }
  let body;
  try { body = await req.json(); } catch (e) {
    return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders);
  }
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || !EMAIL_RE.test(email) || email.length > 254) {
    return jsonResp({ error: 'Enter a valid email address' }, 400, corsHeaders);
  }

  // Per address stops one inbox being flooded; per IP stops one sender working
  // through many addresses.
  if (!await takeSlot(env, 'otp_send_ip', clientIp(req), 10, HOUR_MS) ||
      !await takeSlot(env, 'otp_send_email', email, 3, 15 * 60 * 1000)) {
    return jsonResp({ error: 'Too many codes requested. Try again later.' }, 429, corsHeaders);
  }

  const codeBytes = new Uint32Array(1);
  crypto.getRandomValues(codeBytes);
  const secureCode = String(100000 + (codeBytes[0] % 900000));

  // The browser can read the challenge, so the code goes in it only as a keyed
  // MAC. A plain hash of six digits can be reversed in well under a second.
  const exp = Date.now() + OTP_TTL_MS;
  const codeMac = await otpCodeMac(env, email, exp, secureCode);
  const challenge = await signOtpChallenge(env, { email, codeMac, exp });

  const sendRes = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: env.EMAILJS_SERVICE_ID,
      template_id: env.EMAILJS_TEMPLATE_ID,
      user_id: env.EMAILJS_PUBLIC_KEY,
      accessToken: env.EMAILJS_PRIVATE_KEY,
      template_params: { to_email: email, name: email, code: secureCode },
    }),
  });
  if (!sendRes.ok) {
    const errBody = await sendRes.text().catch(() => '');
    return jsonResp({ error: 'Could not send the verification email: ' + errBody }, 502, corsHeaders);
  }
  return jsonResp({ challenge }, 200, corsHeaders);
}

async function handleVerifyOtp(req, env, corsHeaders) {
  let body;
  try { body = await req.json(); } catch (e) {
    return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders);
  }
  const challenge = typeof body?.challenge === 'string' ? body.challenge : '';
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!challenge || !/^\d{6}$/.test(code)) {
    return jsonResp({ error: 'Enter the 6-digit code' }, 400, corsHeaders);
  }
  let payload;
  try {
    payload = await verifyOtpChallenge(env, challenge);
  } catch (e) {
    return jsonResp({ error: 'That code has expired — request a new one' }, 401, corsHeaders);
  }
  if (Date.now() > payload.exp) {
    return jsonResp({ error: 'That code has expired — request a new one' }, 401, corsHeaders);
  }
  // Counted before checking, so parallel guesses can't get extra tries.
  if (!await takeSlot(env, 'otp_verify', challenge, 5, OTP_TTL_MS)) {
    return jsonResp({ error: 'Too many attempts — request a new code' }, 429, corsHeaders);
  }
  const codeMac = await otpCodeMac(env, payload.email, payload.exp, code);
  if (codeMac !== payload.codeMac) {
    return jsonResp({ error: 'Incorrect code' }, 401, corsHeaders);
  }
  return jsonResp({ ok: true, email: payload.email }, 200, corsHeaders);
}

async function getOtpHmacKey(env) {
  const sa = parseServiceAccount(env.SERVICE_ACCOUNT_JSON);
  const keyMaterial = new TextEncoder().encode('scb-otp-v1:' + sa.private_key);
  return crypto.subtle.importKey('raw', keyMaterial, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function signOtpChallenge(env, payload) {
  const key = await getOtpHmacKey(env);
  const json = JSON.stringify(payload);
  const payloadB64 = b64u(json);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${b64u(sig)}`;
}
async function verifyOtpChallenge(env, challenge) {
  const parts = challenge.split('.');
  if (parts.length !== 2) throw new Error('Malformed challenge');
  const [payloadB64, sigB64] = parts;
  const key = await getOtpHmacKey(env);
  const sig = base64urlDecodeToBuffer(sigB64);
  const valid = await crypto.subtle.verify('HMAC', key, sig, new TextEncoder().encode(payloadB64));
  if (!valid) throw new Error('Invalid signature');
  return JSON.parse(base64urlDecodeToString(payloadB64));
}
async function hmacHex(env, label, value) {
  const sa = parseServiceAccount(env.SERVICE_ACCOUNT_JSON);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(label + ':' + sa.private_key),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const buf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
// Returns a slot taken by takeSlot. If this fails the slot just stays used.
async function giveSlotBack(env, bucket, id) {
  try {
    const token = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
    const url = `${dbBaseUrl(env)}/rate_limits/${bucket}/${await hmacHex(env, 'scb-rate-v1', id)}.json?access_token=${token}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const read = await fetch(url, { headers: { 'X-Firebase-ETag': 'true' } });
      if (!read.ok) return;
      const etag = read.headers.get('ETag');
      const slot = await read.json();
      if (!etag || !slot || !(slot.count > 0)) return;
      const write = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'if-match': etag }, body: JSON.stringify({ start: slot.start, count: slot.count - 1 }) });
      if (write.status !== 412) return;
    }
  } catch (e) {}
}
function otpCodeMac(env, email, exp, code) {
  return hmacHex(env, 'scb-otp-code-v1', JSON.stringify([email, exp, code]));
}

const HOUR_MS = 60 * 60 * 1000;
const MAX_CSP_REPORT_CHARS = 8000;
function clientIp(req) {
  return req.headers.get('CF-Connecting-IP') || 'unknown';
}
// Counts one use of `id` and answers whether it is still within `max` per
// window. Counters live under rate_limits/, which the database rules close to
// everyone but this Worker. The ETag makes each update atomic, so simultaneous
// requests can't share one slot. If the counter can't be updated, the request is
// refused. Addresses and IPs are stored only as keyed MACs.
async function takeSlot(env, bucket, id, max, windowMs) {
  try {
    const token = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
    const key = await hmacHex(env, 'scb-rate-v1', id);
    const url = `${dbBaseUrl(env)}/rate_limits/${bucket}/${key}.json?access_token=${token}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const read = await fetch(url, { headers: { 'X-Firebase-ETag': 'true' } });
      if (!read.ok) break;
      const etag = read.headers.get('ETag');
      const slot = await read.json();
      if (!etag) break;
      const now = Date.now();
      const current = slot && now - slot.start < windowMs ? slot : { start: now, count: 0 };
      if (current.count >= max) return false;
      const write = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'if-match': etag },
        body: JSON.stringify({ start: current.start, count: current.count + 1 })
      });
      if (write.ok) return true;
      if (write.status !== 412) break; // 412: someone else got there first, retry
    }
  } catch (e) {
    console.error('Rate limit check failed:', e.message);
  }
  return false;
}

async function verifyPasswordHash(password, stored) {
  if (typeof stored !== 'string') return false;
  stored = stored.trim();
  // v3: `password` is the key the device derived. Only its SHA-256 is stored, so
  // a copied hash can't be sent back as proof.
  if (stored.indexOf('v3$') === 0) {
    const parts = stored.split('$');
    if (parts.length !== 4 || !/^[0-9a-f]{64}$/.test(password)) return false;
    return await sha256Hex(password) === parts[3];
  }
  if (stored.indexOf('v2$') === 0) {
    const parts = stored.split('$');
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const saltB64 = parts[2];
    if (!Number.isFinite(iterations) || iterations <= 0) return false;
    let saltBytes;
    try { saltBytes = b64DecodeToBuffer(saltB64); } catch (e) { return false; }
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new Uint8Array(saltBytes), iterations, hash: 'SHA-256' }, key, 256);
    const hex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
    return ('v2$' + iterations + '$' + saltB64 + '$' + hex) === stored;
  }
  if (stored.indexOf('$') === -1) return false;
  const salt = stored.split('$')[0];
  const data = new TextEncoder().encode(salt + ':' + password);
  const buf = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  return (salt + '$' + hex) === stored;
}

async function verifyGoogleIdToken(token) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed credential');
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64urlDecodeToString(headerB64));
  const claims = JSON.parse(base64urlDecodeToString(payloadB64));
  if (header.alg !== 'RS256') throw new Error('Unexpected signing algorithm: ' + header.alg);
  const jwks = await getGoogleJwks();
  const jwk = jwks.keys.find(k => k.kid === header.kid);
  if (!jwk) throw new Error('No matching signing key found');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signingInput = new TextEncoder().encode(headerB64 + '.' + payloadB64);
  const signature = base64urlDecodeToBuffer(signatureB64);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signingInput);
  if (!valid) throw new Error('Invalid signature');
  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== 'number' || claims.exp < now) throw new Error('Token has expired');
  if (typeof claims.iat !== 'number' || claims.iat > now + 60) throw new Error('Token issued-at time is in the future');
  const validIssuers = ['accounts.google.com', 'https://accounts.google.com'];
  if (!validIssuers.includes(claims.iss)) throw new Error('Unexpected issuer: ' + claims.iss);
  if (claims.aud !== GOOGLE_CLIENT_ID) throw new Error('Token was not issued for this app');
  if (!claims.sub) throw new Error('Token missing subject (sub) claim');
  return claims;
}

async function getGoogleJwks() {
  if (_jwksCache && Date.now() - _jwksCacheAt < JWKS_TTL_MS) return _jwksCache;
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) throw new Error('Could not fetch Google signing keys (' + res.status + ')');
  const jwks = await res.json();
  _jwksCache = jwks;
  _jwksCacheAt = Date.now();
  return jwks;
}

function derToRawEcdsaSig(derBuf) {
  const b = new Uint8Array(derBuf);
  let p = 0;
  function readLen() { let len = b[p++]; if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = (len << 8) | b[p++]; } return len; }
  function readInt() {
    if (b[p++] !== 0x02) throw new Error('bad DER signature');
    let len = readLen();
    let bytes = Array.from(b.slice(p, p + len)); p += len;
    while (bytes.length > 32 && bytes[0] === 0) bytes.shift();
    if (bytes.length < 32) { const pad = new Array(32 - bytes.length).fill(0); bytes = pad.concat(bytes); }
    return bytes;
  }
  if (b[p++] !== 0x30) throw new Error('bad DER signature');
  readLen();
  const r = readInt(), s = readInt();
  return new Uint8Array(r.concat(s)).buffer;
}
// GET /passkey-challenge — issues a one-time 32-byte challenge signed with an
// HMAC token (60-second TTL). The client passes the token back in the
// /mint-token body alongside the assertion so the Worker can verify the
// challenge was freshly issued by itself and not replayed.
const PASSKEY_CHALLENGE_TTL_MS = 60 * 1000;
async function handlePasskeyChallenge(req, env, corsHeaders) {
  const challengeBytes = crypto.getRandomValues(new Uint8Array(32));
  const challengeB64u = b64u(challengeBytes.buffer);
  const exp = Date.now() + PASSKEY_CHALLENGE_TTL_MS;
  const challengeToken = await signPasskeyChallenge(env, { challengeB64u, exp });
  return jsonResp({ challenge: challengeB64u, challengeToken }, 200, corsHeaders);
}

async function getPasskeyChallengeKey(env) {
  const sa = parseServiceAccount(env.SERVICE_ACCOUNT_JSON);
  const keyMaterial = new TextEncoder().encode('scb-passkey-challenge-v1:' + sa.private_key);
  return crypto.subtle.importKey('raw', keyMaterial, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function signPasskeyChallenge(env, payload) {
  const key = await getPasskeyChallengeKey(env);
  const payloadB64 = b64u(JSON.stringify(payload));
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${b64u(sig)}`;
}
async function verifyPasskeyChallengeToken(env, token) {
  const parts = token.split('.');
  if (parts.length !== 2) throw new Error('Malformed challenge token');
  const [payloadB64, sigB64] = parts;
  const key = await getPasskeyChallengeKey(env);
  const sig = base64urlDecodeToBuffer(sigB64);
  const valid = await crypto.subtle.verify('HMAC', key, sig, new TextEncoder().encode(payloadB64));
  if (!valid) throw new Error('Invalid challenge token signature');
  const payload = JSON.parse(base64urlDecodeToString(payloadB64));
  if (Date.now() > payload.exp) throw new Error('Challenge token expired');
  return payload;
}

async function verifyPasskeyAssertionServer(assertion, user, env) {
  if (typeof assertion.credentialId !== 'string' || typeof assertion.clientDataJSON !== 'string' ||
      typeof assertion.authenticatorData !== 'string' || typeof assertion.signature !== 'string') {
    return false;
  }
  // Verify the server-issued challenge token — prevents replay of captured assertions.
  if (typeof assertion.challengeToken !== 'string') return false;
  let challengePayload;
  try {
    challengePayload = await verifyPasskeyChallengeToken(env, assertion.challengeToken);
  } catch (e) {
    return false;
  }
  const passkeys = Array.isArray(user.passkeys) ? user.passkeys : [];
  const matched = passkeys.find(p => p && p.id === assertion.credentialId);
  if (!matched || !matched.publicKeySpki) return false;
  const clientDataBuf = b64DecodeToBuffer(assertion.clientDataJSON);
  const authDataBuf = b64DecodeToBuffer(assertion.authenticatorData);
  const sigBuf = b64DecodeToBuffer(assertion.signature);
  const spkiBuf = b64DecodeToBuffer(matched.publicKeySpki);
  const clientData = JSON.parse(new TextDecoder().decode(clientDataBuf));
  if (clientData.type !== 'webauthn.get') return false;
  // Stricter than CORS: preview hosts are not trusted to sign anyone in.
  if (clientData.origin !== ALLOWED_ORIGIN) return false;
  // Verify the challenge in clientDataJSON matches what the Worker issued.
  if (clientData.challenge !== challengePayload.challengeB64u) return false;
  if (!await isUserVerifiedForThisSite(authDataBuf)) return false;
  const pubKey = await crypto.subtle.importKey('spki', spkiBuf, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const clientDataHash = await crypto.subtle.digest('SHA-256', clientDataBuf);
  const signedData = new Uint8Array(authDataBuf.byteLength + clientDataHash.byteLength);
  signedData.set(new Uint8Array(authDataBuf), 0);
  signedData.set(new Uint8Array(clientDataHash), authDataBuf.byteLength);
  const rawSig = derToRawEcdsaSig(sigBuf);
  if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, rawSig, signedData.buffer)) return false;
  // One use per challenge, so a captured sign-in can't be sent a second time.
  return takeSlot(env, 'passkey_used', challengePayload.challengeB64u, 1, PASSKEY_CHALLENGE_TTL_MS);
}

// Authenticator data starts with SHA-256 of the site the passkey belongs to,
// then a flags byte: bit 0 means someone was present, bit 2 means the device
// checked who they are (biometric, PIN or similar).
async function isUserVerifiedForThisSite(authDataBuf) {
  const data = new Uint8Array(authDataBuf);
  if (data.length < 37) return false;
  const siteId = new TextEncoder().encode(new URL(ALLOWED_ORIGIN).hostname);
  const expected = new Uint8Array(await crypto.subtle.digest('SHA-256', siteId));
  if (!expected.every((byte, i) => data[i] === byte)) return false;
  return (data[32] & 0x05) === 0x05;
}

function base64urlDecodeToString(str) {
  return new TextDecoder().decode(base64urlDecodeToBuffer(str));
}
function base64urlDecodeToBuffer(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(str.length + (4 - (str.length % 4 || 4)) % 4, '=');
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
function b64DecodeToBuffer(str) {
  const bin = atob(str);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

// Google's access token lasts an hour, so keep it instead of asking for a new one
// on every request. Kept per running copy of the Worker, and dropped five minutes
// early. Only the finished string is kept: a Worker may not share a pending request
// between visitors.
let cachedToken = null;
async function getAccessToken(serviceAccountJson) {
  if (cachedToken && cachedToken.key === serviceAccountJson && Date.now() < cachedToken.until) return cachedToken.token;
  const sa = parseServiceAccount(serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };
  const jwt = await signServiceAccountJwt(sa, claim);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`
  });
  const data = await r.json();
  if (!data.access_token) {
    throw new Error('Token exchange failed: ' + JSON.stringify(data));
  }
  cachedToken = { key: serviceAccountJson, token: data.access_token, until: Date.now() + 55 * 60 * 1000 };
  return data.access_token;
}

async function mintFirebaseCustomToken(serviceAccountJson, uid, customClaims) {
  const sa = parseServiceAccount(serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now,
    exp: now + 3600,
    uid,
    claims: customClaims || {},
  };
  return signServiceAccountJwt(sa, claim);
}

// ── Security lockdown ──────────────────────────────────────────────────
// The owner (and only the owner) can seal the whole site. Sealing is done first
// and fast: `lockdown/active` = true makes the database rules refuse everyone
// else (see js rules `applyLockdown`), /mint-token stops giving out sessions, and
// every open browser signs itself out. Then a copy of the data goes to an R2
// bucket (SCB_VAULT) with a checksum per piece. Nothing is deleted. Only the owner
// can bring the site back (/lockdown/release, or a direct owner write).
const OWNER_NUMBER = '2015';
const INCIDENT_WINDOW_MS = 10 * 60 * 1000;
const INCIDENT_ALERT_THRESHOLD = 5;
const INCIDENTS_PER_HOUR = 20;
// -- Vault stores -----------------------------------------------------------
// Where the lockdown copy goes. Either an R2 bucket (SCB_VAULT) or Backblaze B2 (S3 API, no
// Cloudflare card needed). With VAULT_ENC_KEY set, every piece is encrypted (AES-GCM) before upload.
const _hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
async function _sha256Bytes(data) { return new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data)); }
async function _hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? new TextEncoder().encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data)));
}
// AWS Signature V4 for one S3 request (path-style). Returns the headers to send.
async function s3Sign(env, method, key, payloadHash, extra) {
  const host = env.B2_ENDPOINT, region = env.B2_REGION || (host.split('.')[1] || 'us-west-004');
  const amz = new Date().toISOString().replace(/[:-]|\.\d{3}/g, ''), day = amz.slice(0, 8);
  const path = '/' + env.B2_BUCKET + '/' + key.split('/').map(encodeURIComponent).join('/');
  const hdrs = { host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amz, ...(extra || {}) };
  const names = Object.keys(hdrs).sort();
  const canonical = [method, path, '', ...names.map(n => n + ':' + String(hdrs[n]).trim()), '', names.join(';'), payloadHash].join('\n');
  const scope = `${day}/${region}/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, _hex(await _sha256Bytes(canonical))].join('\n');
  let k = await _hmac('AWS4' + env.B2_APP_KEY, day); k = await _hmac(k, region); k = await _hmac(k, 's3'); k = await _hmac(k, 'aws4_request');
  const sig = _hex(await _hmac(k, toSign));
  return { url: `https://${host}${path}`, headers: { ...hdrs, Authorization: `AWS4-HMAC-SHA256 Credential=${env.B2_KEY_ID}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}` } };
}
async function _encryptPiece(env, text) {
  if (!env.VAULT_ENC_KEY) return new TextEncoder().encode(text);
  const raw = Uint8Array.from(atob(env.VAULT_ENC_KEY), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12); return out;
}
// Returns { put(key, text) -> stored size in bytes, head(key) -> {size}|null, kind } or null when none is set up.
function vaultStore(env) {
  if (env.B2_KEY_ID && env.B2_APP_KEY && env.B2_BUCKET && env.B2_ENDPOINT) {
    return {
      kind: 'b2',
      async put(key, text) {
        const body = await _encryptPiece(env, text), h = _hex(await _sha256Bytes(body));
        const sg = await s3Sign(env, 'PUT', key, h, { 'content-type': 'application/octet-stream' });
        const r = await fetch(sg.url, { method: 'PUT', headers: sg.headers, body });
        if (!r.ok) throw new Error('b2-put-' + r.status);
        return { size: body.length, sha256: h };
      },
      async head(key) {
        const sg = await s3Sign(env, 'HEAD', key, _hex(await _sha256Bytes('')));
        const r = await fetch(sg.url, { method: 'HEAD', headers: sg.headers });
        return r.ok ? { size: Number(r.headers.get('content-length')) } : null;
      }
    };
  }
  if (env.SCB_VAULT) {
    return {
      kind: 'r2',
      async put(key, text) { const body = await _encryptPiece(env, text); await env.SCB_VAULT.put(key, body, { httpMetadata: { contentType: 'application/octet-stream' } }); return { size: body.length, sha256: _hex(await _sha256Bytes(body)) }; },
      head: key => env.SCB_VAULT.head(key)
    };
  }
  return null;
}
const VAULT_PAGE = 500;
const VAULT_REQUEST_BUDGET = 40;
async function lockdownActive(env, accessToken) {
  try { return (await readJson(env, accessToken, 'lockdown/active')) === true; } catch (e) { return false; }
}
async function putJson(env, accessToken, path, value) {
  const r = await fetch(`${dbBaseUrl(env)}/${path}.json?access_token=${accessToken}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  if (!r.ok) throw new Error('write failed: ' + path);
}
// A signed-in account reports that the app blocked something unsafe. Only short facts are kept.
async function handleSecurityIncident(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const number = c.claims.number;
  if (!(await allowPerHour(env, accessToken, 'incident_by_account', 'n' + number, INCIDENTS_PER_HOUR))) return jsonResp({ ok: true, ignored: true }, 200, corsHeaders);
  const kind = String(c.body.kind || '').replace(/[^a-z_:-]/gi, '').slice(0, 40) || 'unknown';
  const reason = String(c.body.reason || '').replace(/[\r\n]+/g, ' ').slice(0, 120);
  const now = Date.now();
  try {
    await putJson(env, accessToken, `security_incidents/${now}_${Math.random().toString(36).slice(2, 7)}`, { at: now, by: number, kind, reason });
    let a = null; try { a = await readJson(env, accessToken, 'security_alert'); } catch (e) {}
    const fresh = a && a.since && now - a.since < INCIDENT_WINDOW_MS;
    const by = Object.assign({}, fresh && a.by || {}); if (Object.keys(by).length < 50) by[number] = true;
    const count = (fresh ? a.count || 0 : 0) + 1;
    await putJson(env, accessToken, 'security_alert', { since: fresh ? a.since : now, count, by, lastAt: now, lastKind: kind, active: count >= INCIDENT_ALERT_THRESHOLD });
  } catch (e) { return jsonResp({ error: 'Could not record' }, 502, corsHeaders); }
  return jsonResp({ ok: true }, 200, corsHeaders);
}
async function sha256Of(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// Copies the database into R2, page by page. Returns { done, cursor, pieces, bytes }.
// Stops after VAULT_REQUEST_BUDGET database reads so one call stays inside the Worker limits;
// the owner calls /lockdown/vault again with the returned cursor until done.
async function exportToVault(env, accessToken, id, cursor) {
  const store = vaultStore(env);
  if (!store) return { done: false, error: 'vault-not-configured' };
  let shallow;
  const sr = await fetch(`${dbBaseUrl(env)}/.json?shallow=true&access_token=${accessToken}`);
  if (!sr.ok) return { done: false, error: 'read-failed' };
  shallow = await sr.json();
  const nodes = Object.keys(shallow || {}).filter(n => n !== 'lockdown' && n !== 'lockdown_private').sort();
  let ni = cursor && cursor.node ? Math.max(0, nodes.indexOf(cursor.node)) : 0;
  let after = cursor && cursor.after || null, piece = cursor && cursor.piece || 0, bytes = 0, reads = 0;
  const manifest = (cursor && cursor.manifest) || { id, startedAt: Date.now(), pieces: [] };
  for (; ni < nodes.length; ni++) {
    const node = nodes[ni];
    for (;;) {
      if (reads >= VAULT_REQUEST_BUDGET) return { done: false, cursor: { node, after, piece, manifest }, pieces: manifest.pieces.length, bytes };
      let q = `orderBy=%22%24key%22&limitToFirst=${VAULT_PAGE + 1}`; if (after !== null) q += `&startAt=${encodeURIComponent(JSON.stringify(after))}`;
      const r = await fetch(`${dbBaseUrl(env)}/${node}.json?${q}&access_token=${accessToken}`); reads++;
      if (!r.ok) return { done: false, error: 'read-failed:' + node, cursor: { node, after, piece, manifest }, pieces: manifest.pieces.length, bytes };
      let data = await r.json();
      if (data === null || typeof data !== 'object') { // a single value, not a list of children
        const rr = await fetch(`${dbBaseUrl(env)}/${node}.json?access_token=${accessToken}`); reads++;
        data = { __value: await rr.json() };
      }
      const keys = Object.keys(data);
      const more = keys.length > VAULT_PAGE;
      const keep = more ? keys.slice(0, VAULT_PAGE) : keys;
      const body = JSON.stringify({ node, keys: keep, data: Object.fromEntries(keep.map(k => [k, data[k]])) });
      const key = `vault/${id}/${node}/${String(piece).padStart(5, '0')}.json`;
      const put = await store.put(key, body);
      const head = await store.head(key);
      const size = put.size;
      if (!head || head.size !== size) return { done: false, error: 'verify-failed:' + key, cursor: { node, after, piece, manifest }, pieces: manifest.pieces.length, bytes };
      manifest.pieces.push({ key, node, count: keep.length, bytes: size, sha256: put.sha256 });
      bytes += size; piece++;
      if (!more) break;
      after = keys[VAULT_PAGE];
    }
    after = null; piece = 0;
  }
  manifest.finishedAt = Date.now();
  await store.put(`vault/${id}/manifest.json`, JSON.stringify(manifest));
  return { done: true, pieces: manifest.pieces.length, bytes };
}
// Owner only. action: start (seal + copy), vault (carry on copying), release (bring the site back online).
async function handleLockdown(req, env, corsHeaders, action) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  const now = Date.now();
  try {
    if (action === 'release') {
      await putJson(env, accessToken, 'lockdown', { active: false, at: now, releasedAt: now });
      await putJson(env, accessToken, 'security_alert', null);
      return jsonResp({ ok: true, active: false }, 200, corsHeaders);
    }
    let id, cursor = null;
    if (action === 'start') {
      id = 'ld_' + now;
      await putJson(env, accessToken, 'lockdown', { active: true, at: now, id, message: 'SoCloudyBro is offline while we check on a security problem. Your messages are safe.' });
      await putJson(env, accessToken, 'lockdown_private', { id, at: now, by: c.claims.number, reason: String(c.body.reason || '').slice(0, 200), vault: 'pending' });
    } else {
      const st = await readJson(env, accessToken, 'lockdown'); const pr = await readJson(env, accessToken, 'lockdown_private');
      if (!st || st.active !== true || !pr || !pr.id) return jsonResp({ error: 'Not locked down' }, 409, corsHeaders);
      id = pr.id; cursor = pr.cursor || null;
    }
    let result;
    try { result = await exportToVault(env, accessToken, id, cursor); } catch (e) { result = { done: false, error: 'vault-failed' }; }
    await putJson(env, accessToken, 'lockdown_private/vault', result.done ? 'done' : (result.error ? 'failed:' + result.error : 'partial'));
    await putJson(env, accessToken, 'lockdown_private/cursor', result.done ? null : (result.cursor || null));
    return jsonResp({ ok: true, active: true, id, vault: result.done ? 'done' : (result.error ? 'failed' : 'partial'), error: result.error || null, pieces: result.pieces || 0 }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not complete' }, 502, corsHeaders); }
}

// Finds the account number for an email, so the app no longer needs every email in the public user list.
// Step 1 of moving email out of `users` (see EMAIL_DOB_PLAN.md). Works while the email is still in `users`
// and after it has moved to `users_private`. Same answer shape for "no such email", and limited per IP.
// Sign-up's "is this number free?", so the app never has to download the account list.
// Answers only about the numbers asked for. A deleted or reserved number is not free.
const NUMBER_CHECKS_PER_HOUR = 120;
// Which two questions an account chose, never the answers or their hashes. The answers are checked by /mint-token.
async function handleRecoveryQuestions(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const n = body && body.number;
  if (!Number.isInteger(n) || n < 1000 || n > 99999) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (!(await allowPerHour(env, accessToken, 'recovery_questions', callerIp(req), 30))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  const user = await readJson(env, accessToken, `users/${n}`);
  const qs = user && !user.deleted && !user.banned && Array.isArray(user.secQuestions) && user.secQuestions.length === 2 ? user.secQuestions.map(q => String((q && q.q) || '')) : null;
  return jsonResp({ ok: true, exists: !!(user && !user.deleted), questions: qs }, 200, corsHeaders);
}
async function handleNumberFree(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const asked = body && body.numbers;
  if (!Array.isArray(asked) || !asked.length || asked.length > 12 || !asked.every(n => Number.isInteger(n) && n >= 1000 && n <= 99999)) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (!(await allowPerHour(env, accessToken, 'number_free', callerIp(req), NUMBER_CHECKS_PER_HOUR))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  try {
    const reserved = Object.values((await readJson(env, accessToken, 'admin_site/reserved_numbers')) || {}).map(Number);
    const free = [];
    await Promise.all(asked.map(async n => {
      if (String(n) === OWNER_NUMBER || reserved.includes(n)) return;
      if (!(await readJson(env, accessToken, `users/${n}`))) free.push(n);
    }));
    return jsonResp({ ok: true, free: asked.filter(n => free.includes(n)) }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
}
const LOGIN_LOOKUPS_PER_HOUR = 30;
async function handleLoginLookup(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const email = String((body && body.email) || '').trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) return jsonResp({ ok: true, number: null }, 200, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (!(await allowPerHour(env, accessToken, 'login_lookup', callerIp(req), LOGIN_LOOKUPS_PER_HOUR))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  try {
    const users = usersFromRaw(await readJson(env, accessToken, 'users'));
    let hit = users.find(u => String(u.email || '').trim().toLowerCase() === email);
    if (!hit) {
      const privs = (await readJson(env, accessToken, 'users_private')) || {};
      const n = Object.keys(privs).find(k => privs[k] && String(privs[k].email || '').trim().toLowerCase() === email);
      if (n) hit = { number: Number(n) };
    }
    return jsonResp({ ok: true, number: hit ? Number(hit.number) : null }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
}
// Owner only. Reads one account's email for the admin screen now that it is not in the public record.
// Every lookup is written to the audit log (who looked at which account, never the email itself).
async function handleAdminAccountEmail(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  const n = Number(c.body.number);
  if (!Number.isInteger(n) || n < 1) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  try {
    const priv = await readJson(env, accessToken, `users_private/${n}`);
    let email = priv && priv.email ? String(priv.email) : '';
    if (!email) { const u = await readJson(env, accessToken, `users/${n}`); email = u && u.email ? String(u.email) : ''; }
    const now = Date.now();
    await putJson(env, accessToken, `admin_site/audit_log/w${now}_${Math.random().toString(36).slice(2, 8)}`, { at: now, by: Number(c.claims.number), action: 'viewed account email', target: n });
    return jsonResp({ ok: true, email }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
}
// A parent who made a child profile (users/<child>.childOf is the caller) stores the child's birth date privately.
// The parent cannot write the child's private record, and the date must not sit in the public record.
// Never overwrites a date that is already there.
async function handleChildPrivate(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const child = Number(c.body.childNumber), bd = String(c.body.birthdate || '');
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bd);
  if (!Number.isInteger(child) || child < 1 || !m || Number(m[2]) < 1 || Number(m[2]) > 12 || Number(m[3]) < 1 || Number(m[3]) > 31 || Number(m[1]) < 1900 || new Date(bd + 'T00:00:00Z') > new Date()) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  try {
    const user = await readJson(env, accessToken, `users/${child}`);
    if (!user || user.deleted || String(user.childOf) !== c.claims.number) return jsonResp({ error: 'Not your child profile' }, 403, corsHeaders);
    const existing = await readJson(env, accessToken, `users_private/${child}/birthdate`);
    if (hasVal(existing)) return jsonResp({ error: 'Already saved' }, 409, corsHeaders);
    await putJson(env, accessToken, `users_private/${child}/birthdate`, bd);
    await putJson(env, accessToken, `users/${child}/bday`, `${m[2]}-${m[3]}`);
    return jsonResp({ ok: true }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not save' }, 502, corsHeaders); }
}
// Owner only. Moves email and birth date out of the public `users` records (step 3 of EMAIL_DOB_PLAN.md).
// mode: dry (counts only) | copy (fill missing private values) | strip (remove public ones, refuses unless
// everything is safely copied) | restore (put private values back in public: the undo).
// Answers carry counts and account numbers only, never an email or a date.
const MIGRATE_FIELDS = ['email', 'birthdate'];
const hasVal = (v) => v !== undefined && v !== null && v !== '';
function migrateScan(users, privs) {
  const r = { accounts: users.length, withEmail: 0, withBirthdate: 0, missing: 0, conflicts: [], alreadyPrivate: 0, noBday: 0 };
  for (const u of users) {
    const n = u.number, pr = (privs && privs[n]) || {};
    let miss = false, conflict = false;
    for (const f of MIGRATE_FIELDS) {
      if (!hasVal(u[f])) continue;
      if (f === 'email') r.withEmail++; else r.withBirthdate++;
      if (!hasVal(pr[f])) miss = true;
      else if (String(pr[f]) !== String(u[f])) conflict = true;
      else r.alreadyPrivate++;
    }
    if (miss) r.missing++;
    if (conflict) r.conflicts.push(n);
    if (hasVal(u.birthdate) && !hasVal(u.bday)) r.noBday++;
  }
  return r;
}
async function handleMigrateEmailDob(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  const mode = String(c.body.mode || '');
  if (!['dry', 'copy', 'strip', 'restore'].includes(mode)) return jsonResp({ error: 'Bad mode' }, 400, corsHeaders);
  try {
    const users = usersFromRaw(await readJson(env, accessToken, 'users'));
    const privs = (await readJson(env, accessToken, 'users_private')) || {};
    const now = Date.now();
    const scan = migrateScan(users, privs);
    const summary = { accounts: scan.accounts, withEmail: scan.withEmail, withBirthdate: scan.withBirthdate, missing: scan.missing, conflicts: scan.conflicts, noBday: scan.noBday };
    if (mode === 'dry') {
      await putJson(env, accessToken, 'migration/email_dob_dry', { at: now, missing: scan.missing, conflicts: scan.conflicts.length });
      return jsonResp({ ok: true, mode, ...summary }, 200, corsHeaders);
    }
    let changed = 0, failed = 0;
    if (mode === 'copy') {
      for (const u of users) {
        const n = u.number, pr = privs[n] || {};
        for (const f of MIGRATE_FIELDS) {
          if (!hasVal(u[f]) || hasVal(pr[f])) continue; // never overwrite a private value
          try { await putJson(env, accessToken, `users_private/${n}/${f}`, u[f]); const back = await readJson(env, accessToken, `users_private/${n}/${f}`); if (String(back) === String(u[f])) changed++; else failed++; }
          catch (e) { failed++; }
        }
        if (hasVal(u.birthdate) && !hasVal(u.bday)) {
          const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(u.birthdate));
          if (m) { try { await putJson(env, accessToken, `users/${n}/bday`, `${m[1]}-${m[2]}`); changed++; } catch (e) { failed++; } }
        }
      }
      return jsonResp({ ok: failed === 0, mode, changed, failed, ...summary }, 200, corsHeaders);
    }
    if (mode === 'strip') {
      if (scan.missing !== 0 || scan.conflicts.length !== 0) return jsonResp({ error: 'Not safe yet', ...summary }, 409, corsHeaders);
      for (const u of users) {
        const n = u.number, pr = privs[n] || {};
        for (const f of MIGRATE_FIELDS) {
          if (!hasVal(u[f])) continue;
          if (String(pr[f]) !== String(u[f])) { failed++; continue; } // checked again per field
          try { await putJson(env, accessToken, `users/${n}/${f}`, null); changed++; } catch (e) { failed++; }
        }
      }
      await putJson(env, accessToken, 'migration/email_dob', { at: now, stripped: changed, failed });
      return jsonResp({ ok: failed === 0, mode, changed, failed }, 200, corsHeaders);
    }
    // restore
    for (const u of users) {
      const n = u.number, pr = privs[n] || {};
      for (const f of MIGRATE_FIELDS) {
        if (hasVal(u[f]) || !hasVal(pr[f])) continue;
        try { await putJson(env, accessToken, `users/${n}/${f}`, pr[f]); changed++; } catch (e) { failed++; }
      }
    }
    await putJson(env, accessToken, 'migration/email_dob', null);
    return jsonResp({ ok: failed === 0, mode, changed, failed }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not complete' }, 502, corsHeaders); }
}
// POST /migrate/pwd {mode} - owner only. Moves password hashes off the public user list (PASSWORD_HASH_PLAN.md).
// dry: counts only | copy: fill missing private hashes (never overwrite), then mark the verified accounts |
// strip: refuses unless nothing is missing or different; in ONE request marks each account and removes its public
// hash | restore: put the public hash back from the private one (the undo). Answers hold counts only, never a hash.
async function patchRoot(env, accessToken, updates) {
  const r = await fetch(`${dbBaseUrl(env)}/.json?access_token=${accessToken}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates) });
  if (!r.ok) throw new Error('write failed');
}
const isHash = (v) => typeof v === 'string' && v !== '';
function pwdScan(users, privs, marks) {
  const r = { accounts: users.length, withPublic: 0, withPrivate: 0, missing: 0, differing: 0, marked: 0, publicOnlyUnmarked: 0 };
  const missing = [], differing = [];
  for (const u of users) {
    const n = u.number, pr = (privs && privs[n] && privs[n].pwd);
    if (isHash(pr)) r.withPrivate++;
    if (marks && marks[n] === true) r.marked++;
    if (!isHash(u.pwd)) continue;
    r.withPublic++;
    if (!isHash(pr)) { r.missing++; missing.push(n); }
    else if (pr !== u.pwd) { r.differing++; differing.push(n); }
    else if (!(marks && marks[n] === true)) r.publicOnlyUnmarked++;
  }
  return { r, missing, differing };
}
async function handleMigratePwd(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  const mode = String(c.body.mode || '');
  if (!['dry', 'copy', 'strip', 'restore'].includes(mode)) return jsonResp({ error: 'Bad mode' }, 400, corsHeaders);
  try {
    const users = usersFromRaw(await readJson(env, accessToken, 'users'));
    const privs = (await readJson(env, accessToken, 'users_private')) || {};
    const marks = (await readJson(env, accessToken, 'migration/pwd_moved')) || {};
    const now = Date.now();
    const { r: summary, missing } = pwdScan(users, privs, marks);
    if (mode === 'dry') {
      await putJson(env, accessToken, 'migration/pwd_dry', { at: now, missing: summary.missing, differing: summary.differing });
      return jsonResp({ ok: true, mode, ...summary }, 200, corsHeaders);
    }
    if (mode === 'copy') {
      const up = {};
      for (const u of users) { if (isHash(u.pwd) && !isHash(privs[u.number] && privs[u.number].pwd)) up[`users_private/${u.number}/pwd`] = u.pwd; }
      let changed = 0, failed = 0;
      if (Object.keys(up).length) { try { await patchRoot(env, accessToken, up); } catch (e) { failed = Object.keys(up).length; } }
      // Read everything back, and mark only the accounts whose private hash now equals the public one.
      const after = (await readJson(env, accessToken, 'users_private')) || {};
      const mk = {};
      for (const u of users) {
        if (!isHash(u.pwd)) continue;
        const pr = after[u.number] && after[u.number].pwd;
        if (pr === u.pwd) { if (up[`users_private/${u.number}/pwd`] !== undefined) changed++; if (marks[u.number] !== true) mk[`migration/pwd_moved/${u.number}`] = true; }
        else if (up[`users_private/${u.number}/pwd`] !== undefined) failed++;
      }
      if (Object.keys(mk).length) { try { await patchRoot(env, accessToken, mk); } catch (e) { failed += Object.keys(mk).length; } }
      return jsonResp({ ok: failed === 0, mode, changed, failed, ...summary }, 200, corsHeaders);
    }
    if (mode === 'strip') {
      if (summary.missing !== 0 || summary.differing !== 0) return jsonResp({ error: 'Not safe yet', ...summary }, 409, corsHeaders);
      const up = {}; let changed = 0;
      for (const u of users) {
        if (!isHash(u.pwd)) continue;
        up[`migration/pwd_moved/${u.number}`] = true; // marker first, in the same request: never neither
        up[`users/${u.number}/pwd`] = null;
        changed++;
      }
      let failed = 0;
      if (changed) { try { await patchRoot(env, accessToken, up); } catch (e) { failed = changed; changed = 0; } }
      await putJson(env, accessToken, 'migration/pwd', { at: now, stripped: changed, failed });
      return jsonResp({ ok: failed === 0, mode, changed, failed }, 200, corsHeaders);
    }
    // restore
    const up = {}; let changed = 0;
    for (const u of users) {
      const pr = privs[u.number] && privs[u.number].pwd;
      if (isHash(u.pwd) || !isHash(pr) || marks[u.number] !== true) continue;
      up[`users/${u.number}/pwd`] = pr; up[`migration/pwd_moved/${u.number}`] = null; changed++;
    }
    let failed = 0;
    if (changed) { try { await patchRoot(env, accessToken, up); } catch (e) { failed = changed; changed = 0; } }
    await putJson(env, accessToken, 'migration/pwd', null);
    return jsonResp({ ok: failed === 0, mode, changed, failed }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not complete' }, 502, corsHeaders); }
}
// Owner only. One page of the database per call, for the owner's own download (no R2, no card).
// Body: {} gives the list of top-level nodes; {node, after} gives one page of that node.
async function handleLockdownExport(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  try {
    const b = c.body || {};
    if (!b.node) {
      const sr = await fetch(`${dbBaseUrl(env)}/.json?shallow=true&access_token=${accessToken}`);
      if (!sr.ok) return jsonResp({ error: 'read-failed' }, 502, corsHeaders);
      const nodes = Object.keys((await sr.json()) || {}).filter(n => n !== 'lockdown' && n !== 'lockdown_private').sort();
      return jsonResp({ ok: true, nodes }, 200, corsHeaders);
    }
    const node = String(b.node); if (!/^[A-Za-z0-9_\-]{1,64}$/.test(node)) return jsonResp({ error: 'Bad node' }, 400, corsHeaders);
    const after = typeof b.after === 'string' ? b.after : null;
    let q = `orderBy=%22%24key%22&limitToFirst=${VAULT_PAGE + 1}`; if (after !== null) q += `&startAt=${encodeURIComponent(JSON.stringify(after))}`;
    const r = await fetch(`${dbBaseUrl(env)}/${node}.json?${q}&access_token=${accessToken}`);
    if (!r.ok) return jsonResp({ error: 'read-failed' }, 502, corsHeaders);
    let data = await r.json();
    if (data === null || typeof data !== 'object') {
      const rr = await fetch(`${dbBaseUrl(env)}/${node}.json?access_token=${accessToken}`);
      return jsonResp({ ok: true, node, data: { __value: await rr.json() }, next: null }, 200, corsHeaders);
    }
    const keys = Object.keys(data); const more = keys.length > VAULT_PAGE; const keep = more ? keys.slice(0, VAULT_PAGE) : keys;
    return jsonResp({ ok: true, node, data: Object.fromEntries(keep.map(k => [k, data[k]])), next: more ? keys[VAULT_PAGE] : null }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not complete' }, 502, corsHeaders); }
}

function dbBaseUrl(env) {
  return `https://${env.FIREBASE_PROJECT_ID}-default-rtdb.europe-west1.firebasedatabase.app`;
}

function parseServiceAccount(serviceAccountJson) {
  let sa;
  try {
    sa = JSON.parse(serviceAccountJson);
  } catch(e) {
    throw new Error('SERVICE_ACCOUNT_JSON is not valid JSON: ' + e.message);
  }
  if (!sa.client_email || !sa.private_key) {
    throw new Error('SERVICE_ACCOUNT_JSON missing client_email or private_key fields');
  }
  return sa;
}

async function signServiceAccountJwt(sa, claim) {
  const header = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64u(JSON.stringify(claim));
  const unsigned = `${header}.${payload}`;
  const keyPem = sa.private_key.replace(/\\n/g, '\n');
  const keyData = keyPem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '');
  let keyBuf;
  try {
    keyBuf = Uint8Array.from(atob(keyData), c => c.charCodeAt(0));
  } catch(e) {
    throw new Error('Failed to decode private_key base64: ' + e.message);
  }
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8', keyBuf.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false, ['sign']
  );
  const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cryptoKey, new TextEncoder().encode(unsigned));
  const sig = b64u(sigBuf);
  return `${unsigned}.${sig}`;
}

function b64u(input) {
  const str = typeof input === 'string' ? input : String.fromCharCode(...new Uint8Array(input));
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jsonResp(obj, status, corsHeaders) {
  return new Response(JSON.stringify(obj), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}
