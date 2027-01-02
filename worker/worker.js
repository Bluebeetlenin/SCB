
function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (origin === 'https://socloudybro.vercel.app') return true;
  try {
    const u = new URL(origin);
    return u.protocol === 'https:' && u.port === '' &&
           /^socloudybro-[a-z0-9-]+-syntax-group\.vercel\.app$/.test(u.hostname);
  } catch { return false; }
}
const ALLOWED_ORIGIN = 'https://socloudybro.vercel.app';
const GOOGLE_CLIENT_ID = '838238846995-462tmfqv9p4mthurorumg30d2uq4qin1.apps.googleusercontent.com';
const PRIVATE_PASSWORDS_SINCE = Date.UTC(2026, 9, 12);

const WORKER_VERSION = '2027-01-04-known-devices';

let _jwksCache = null;
let _jwksCacheAt = 0;
const JWKS_TTL_MS = 10 * 60 * 1000;

export default {
  // Cron (wrangler.toml): checks two of the non-Steam games per run.
  async scheduled(event, env) {
    await refreshGameNews(env, event.scheduledTime);
  },

  async fetch(req, env) {
    const reqOrigin = req.headers.get('Origin') || '';
    const corsHeaders = {
      'Access-Control-Allow-Origin': isAllowedOrigin(reqOrigin) ? reqOrigin : ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Deploy-Key',
      'Vary': 'Origin',
    };

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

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
      if (path === '/parent/children' && req.method === 'POST') {
        return await handleParentChildren(req, env, corsHeaders);
      }
      if (path === '/parent/link' && req.method === 'POST') {
        return await handleParentLink(req, env, corsHeaders);
      }
      if (path === '/parent/unlink' && req.method === 'POST') {
        return await handleParentUnlink(req, env, corsHeaders);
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
      if (path === '/gamesearch' && req.method === 'GET') {
        return await handleGameSearch(req, env, corsHeaders);
      }
      if (path === '/gametop' && req.method === 'GET') {
        return await handleGameTop(req, env, corsHeaders);
      }
      if (path === '/gameicons' && req.method === 'GET') {
        return await handleGameIcons(req, env, corsHeaders);
      }
      if (path === '/gamenews' && req.method === 'GET') {
        return await handleGameNews(req, env, corsHeaders);
      }
      if (path === '/csp-report' && req.method === 'POST') {
        return await handleCspReport(req, env, corsHeaders);
      }

      if (path === '/account/email' && req.method === 'POST') {
        return await handleAccountEmail(req, env, corsHeaders);
      }
      if (path === '/account/google' && req.method === 'POST') {
        return await handleAccountGoogle(req, env, corsHeaders);
      }
      const recovery = /^\/recovery\/(start|state|withdraw|code|setup|finish|mine|approve|stop)$/.exec(path);
      if (recovery && req.method === 'POST') {
        return await handleRecovery(req, env, corsHeaders, recovery[1]);
      }
      if (path === '/admin/recovery' && req.method === 'POST') {
        return await handleAdminRecovery(req, env, corsHeaders);
      }
      if (path === '/recovery/questions' && req.method === 'POST') {
        return await handleRecoveryQuestions(req, env, corsHeaders);
      }
      if (path === '/number-free' && req.method === 'POST') {
        return await handleNumberFree(req, env, corsHeaders);
      }
      if (path === '/google-lookup' && req.method === 'POST') {
        return await handleGoogleLookup(req, env, corsHeaders);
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
      if (path === '/migrate/messages' && req.method === 'POST') {
        return await handleMigrateMessages(req, env, corsHeaders);
      }
      if (path === '/admin/self-destruct' && req.method === 'POST') {
        return await handleSelfDestruct(req, env, corsHeaders);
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

      if (path === '/admin/rules' && req.method === 'POST') {
        return await handleAdminRules(req, env, corsHeaders);
      }

      if (path === '/sessions/revoke' && req.method === 'POST') {
        return await handleSessionsRevoke(req, env, corsHeaders);
      }

      if (path === '/push/key' && req.method === 'GET') {
        return handlePushKey(env, corsHeaders);
      }
      if (path === '/push/subscribe' && req.method === 'POST') {
        return await handlePushSubscribe(req, env, corsHeaders);
      }
      if (path === '/push/notify' && req.method === 'POST') {
        return await handlePushNotify(req, env, corsHeaders);
      }

      if (path === '/admin/devkey' && req.method === 'POST') {
        return await handleDevKey(req, env, corsHeaders);
      }

      if (path === '/deploy' && req.method === 'POST') {
        return await handleDeploy(req, env, corsHeaders);
      }

      return new Response('Not Found', { status: 404, headers: corsHeaders });

    } catch(e) {
      console.error('Worker error:', e.message);
      if (e.busy) return jsonResp({ error: 'The server could not check that. Please try again in a moment.' }, 502, corsHeaders);
      return new Response(JSON.stringify({ error: 'Something went wrong. Please try again.' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }
};

// Every try is counted before it is checked, so parallel guesses cannot slip past.
// The per-connection count stops one place locking someone else out; the account
// count is the ceiling for guesses spread over many addresses. Null means refused.
// A device that has signed in to this account before has a count of its own, so a stranger's guesses
// cannot keep its owner out. A Google sign-in or a passkey cannot be guessed, so only the connection is counted.
async function takeSignInTry(env, accessToken, ip, who, { mark, unguessable } = {}) {
  const hash = isSecret(mark) ? await sha256Hex(mark) : null;
  const known = hash && !!(await readJson(env, accessToken, `signin_marks/${who}/${hash}`));
  const byIp = ['mint_fail_ip', ip, MINT_FAILS_PER_IP, HOUR_MS];
  const slots = known ? [['mint_try_mark', who + '|' + hash, MINT_TRIES_PER_MARK, HOUR_MS]] : unguessable ? [byIp]
    : [byIp, ['mint_try_pair', who + '|' + ip, MINT_TRIES_PER_PAIR, 5 * 60 * 1000], ['mint_try_acct', who, MINT_TRIES_PER_ACCOUNT, HOUR_MS]];
  for (const [bucket, id, max, ms] of slots) {
    if (!await takeSlot(env, bucket, id, max, ms)) {
      if (bucket !== 'mint_fail_ip') await noteLockout(env, accessToken, who);
      return null;
    }
  }
  return { handBack: async () => { for (const [bucket, id] of slots) await giveSlotBack(env, bucket, id); } };
}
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
  if (!isAccountNumber(number) || !hasProof) {
    return jsonResp({ error: 'Missing number and a recognized proof' }, 400, corsHeaders);
  }

  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);

  if (String(number) !== OWNER_NUMBER && await lockdownActive(env, accessToken)) {
    return jsonResp({ error: 'SoCloudyBro is offline for safety. Please try again later.', lockdown: true }, 503, corsHeaders);
  }

  const who = String(number), byKey = !!(typeof googleCredential === 'string' && googleCredential) || !!(passkeyAssertion && typeof passkeyAssertion === 'object');
  const tries = await takeSignInTry(env, accessToken, clientIp(req), who, { mark: body.signInMark, unguessable: byKey });
  if (!tries) return jsonResp({ error: 'Too many attempts. Try again later.' }, 429, corsHeaders);
  const { handBack } = tries;

  const userUrl = `${dbBaseUrl(env)}/users/${encodeURIComponent(number)}.json?access_token=${accessToken}`;
  const userRes = await fetch(userUrl);
  if (!userRes.ok) {
    await handBack();
    return jsonResp({ error: 'Could not look up account' }, 502, corsHeaders);
  }
  const user = await userRes.json();
  try {
    await addPrivatePassword(user, number, env, accessToken);
    await addPrivatePasskeys(user, number, env, accessToken);
    await addPrivateSecQuestions(user, number, env, accessToken);
  } catch (e) {
    await handBack(); // nothing was judged, so the try does not count
    return jsonResp({ error: 'Could not look up account' }, 502, corsHeaders);
  }

  // Security answers are easier to guess than a password, so they get far fewer tries.
  const byAnswers = !byKey && isValidSecAnswers(secAnswers);
  if (byAnswers && !await takeSlot(env, 'answers_acct', who, ANSWER_TRIES_PER_DAY, 24 * HOUR_MS)) {
    await noteLockout(env, accessToken, who);
    return jsonResp({ error: 'Too many attempts. Try again tomorrow.' }, 429, corsHeaders);
  }

  const verified = user ? await verifyMintProof(user, { password, googleCredential, passkeyAssertion, secAnswers }, env) : false;
  if (!verified) return jsonResp({ error: 'Invalid credentials' }, 401, corsHeaders);
  if (byAnswers) await giveSlotBack(env, 'answers_acct', who);
  // Said only to someone who has proved the account is theirs.
  if (user.banned || user.deleted) return jsonResp({ error: 'Account is not available' }, 403, corsHeaders);
  // This person holds the Google account, so it is theirs even if somebody copied its id.
  if (typeof googleCredential === 'string' && googleCredential) {
    try { await keepGoogleLink(env, accessToken, user.googleSub, who); await confirmByGoogle(env, accessToken, who, await verifyGoogleIdToken(googleCredential)); }
    catch (e) { console.warn('google link', e.message); }
  }

  if (body.checkOnly === true) {
    await handBack();
    return jsonResp({ ok: true, checkOnly: true }, 200, corsHeaders);
  }

  let twoFaState = 'off', redo2fa, byEmail = false;
  if (env.ENFORCE_2FA === '1' || body.check2fa === true || (typeof body.backupCode === 'string' && body.backupCode)) {
    // A second-step code gets its own, tighter count.
    const guessing = !!(body.totpCode || body.backupCode);
    if (guessing && !await takeSlot(env, 'mfa_try_acct', who, MFA_TRIES_PER_HOUR, HOUR_MS)) {
      await noteLockout(env, accessToken, who);
      return jsonResp({ error: 'Too many attempts. Try again later.' }, 429, corsHeaders);
    }
    let twoFa;
    try { twoFa = await checkTwoFactor(user, number, body, env, accessToken); }
    catch (e) { return jsonResp({ error: 'Could not check the second step. Try again.' }, 502, corsHeaders); }
    twoFaState = !twoFa.required ? 'not-required' : (twoFa.via === 'trusted' ? 'trusted' : 'verified');
    redo2fa = twoFa.redo; byEmail = twoFa.via === 'email';
    if (twoFa.required && !twoFa.ok) {
      if (twoFa.wrongCode) return jsonResp({ error: 'Incorrect code', need2fa: true, mailed: twoFa.mailed }, 401, corsHeaders);
      await handBack();
      return jsonResp({ error: 'Two-factor code required', need2fa: true, mailed: twoFa.mailed }, 403, corsHeaders);
    }
    if (guessing) await giveSlotBack(env, 'mfa_try_acct', who);
  }

  await handBack();

  const customToken = await mintFirebaseCustomToken(env.SERVICE_ACCOUNT_JSON, 'u' + number, { number: String(number), email: (user.email || '').toLowerCase() });
  // Someone who has the code, or a passkey, needs no recovery. Whoever asked for one is not them.
  let deviceMark, signInMark;
  try { signInMark = await markDevice(env, accessToken, who, body.signInMark, 'signin_marks'); } catch (e) { console.warn('sign-in mark', e.message); }
  if ((twoFaState === 'verified' && !byEmail) || (passkeyAssertion && typeof passkeyAssertion === 'object' && !googleCredential)) {
    await Promise.all(['recovery', 'recovery_stopped'].map(k => putJson(env, accessToken, `${k}/${who}`, null)));
    if (twoFaState === 'verified' && !byEmail) try { deviceMark = await markDevice(env, accessToken, who, body.deviceMark); } catch (e) { console.warn('device mark', e.message); }
  }
  return jsonResp({ token: customToken, twoFa: twoFaState, deviceMark, signInMark, redo2fa }, 200, corsHeaders);
}

const BLACKLIST_ADD_PER_HOUR = 5;
const BLACKLIST_CHECKS_PER_HOUR = 120;
const MINT_FAILS_PER_IP = 30;
const MINT_TRIES_PER_PAIR = 5, MINT_TRIES_PER_ACCOUNT = 40, MINT_TRIES_PER_MARK = 20, MFA_TRIES_PER_HOUR = 10, ANSWER_TRIES_PER_DAY = 5;
function callerIp(req) { return req.headers.get('CF-Connecting-IP') || null; }
function validDeviceId(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{6,80}$/.test(id); }
async function readBlacklist(env, accessToken) {
  const r = await fetch(`${dbBaseUrl(env)}/blacklist.json?access_token=${accessToken}`);
  if (!r.ok) throw new Error('blacklist read failed');
  const raw = await r.json();
  const list = (Array.isArray(raw) ? raw : Object.values(raw || {})).filter(Boolean);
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
const BLACKLIST_IP_DAYS_DEFAULT = 7;
const v2On = env => env.BLACKLIST_V2 === '1';
const ipDays = env => (Number(env.BLACKLIST_IP_DAYS) > 0 ? Number(env.BLACKLIST_IP_DAYS) : BLACKLIST_IP_DAYS_DEFAULT);
function cleanEmail(e) { e = typeof e === 'string' ? e.trim().toLowerCase() : ''; return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null; }
async function emailHashOf(email) { const e = cleanEmail(email); return e ? (await sha256Hex('scb-bl-email:' + e)).slice(0, 32) : null; }
async function clueOf(req, body) {
  const ua = (req.headers.get('User-Agent') || '').replace(/[\d._]+/g, '').slice(0, 200);
  const lang = typeof body.lang === 'string' ? body.lang.slice(0, 20) : '';
  const scr = typeof body.screen === 'string' && /^\d{2,5}x\d{2,5}$/.test(body.screen) ? body.screen : '';
  return (await sha256Hex('scb-bl-clue:' + ua + '|' + lang + '|' + scr)).slice(0, 16);
}
function entryBlocks(b, who, env, now) {
  // Members can see each other's device ids, so an id alone does not prove it is the same device.
  if (b.deviceId === who.deviceId && (!v2On(env) || !b.clue || !who.clue || b.clue === who.clue || (who.ip && b.ip === who.ip))) return true;
  if (!v2On(env)) return !!(who.ip && b.ip === who.ip);
  if (b.emailHash && who.emailHash && b.emailHash === who.emailHash) return true;
  if (who.ip && b.ip === who.ip) {
    const until = b.ipUntil || (b.blockedAt ? b.blockedAt + ipDays(env) * 86400000 : 0);
    if (!until || now > until) return false;
    return !b.clue || !who.clue || b.clue === who.clue;
  }
  return false;
}
async function handleBlacklistCheck(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const deviceId = body && body.deviceId;
  if (!validDeviceId(deviceId)) return jsonResp({ error: 'Missing deviceId' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (!(await allowPerHour(env, accessToken, 'blacklist_check', callerIp(req), BLACKLIST_CHECKS_PER_HOUR))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  let list; try { list = await readBlacklist(env, accessToken); } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  const who = { deviceId, ip: callerIp(req) };
  if (v2On(env)) { who.emailHash = await emailHashOf(body.email); who.clue = await clueOf(req, body); }
  const now = Date.now();
  return jsonResp({ blocked: list.some(b => entryBlocks(b, who, env, now)) }, 200, corsHeaders);
}
async function googleEmail(credential) {
  if (typeof credential !== 'string' || !credential) return null;
  try { const g = await verifyGoogleIdToken(credential); return g.email_verified === true ? cleanEmail(g.email) : null; }
  catch (e) { return null; }
}
async function handleBlacklistAdd(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const deviceId = body && body.deviceId;
  if (!validDeviceId(deviceId)) return jsonResp({ error: 'Missing deviceId' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const ip = callerIp(req);
  if (ip && !(await allowPerHour(env, accessToken, 'blacklist_add', ip, BLACKLIST_ADD_PER_HOUR))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  let list; try { list = await readBlacklist(env, accessToken); } catch (e) { return jsonResp({ error: 'Could not save' }, 502, corsHeaders); }
  const nowAdd = Date.now();
  const entry = { deviceId, ip: ip || null, reason: 'underage_signup', blockedAt: nowAdd };
  try {
    const sr = await fetch(`${dbBaseUrl(env)}/admin_site/ban_settings/defaultDays.json?access_token=${accessToken}`);
    if (sr.ok) { const d = await sr.json(); if (d === 0) entry.permanent = true; else if (typeof d === 'number' && d > 0 && d <= 3650) entry.expiresAt = nowAdd + Math.round(d) * 86400000; }
  } catch (e) {}
  if (v2On(env)) {
    entry.ipUntil = nowAdd + ipDays(env) * 86400000;
    entry.clue = await clueOf(req, body);
    const proven = await googleEmail(body.googleCredential);
    if (proven && proven === cleanEmail(body.email)) entry.emailHash = await emailHashOf(proven);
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

let _fbJwksCache = null, _fbJwksAt = 0;
async function getFirebaseJwks() {
  if (_fbJwksCache && Date.now() - _fbJwksAt < JWKS_TTL_MS) return _fbJwksCache;
  const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  if (!res.ok) throw new Error('Could not fetch signing keys (' + res.status + ')');
  _fbJwksCache = await res.json(); _fbJwksAt = Date.now();
  return _fbJwksCache;
}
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
const busy = why => Object.assign(new Error(why), { busy: true });
async function readJson(env, accessToken, path) {
  const r = await fetch(`${dbBaseUrl(env)}/${path}.json?access_token=${accessToken}`);
  if (!r.ok) throw busy('read failed: ' + path);
  return r.json();
}
const ACCOUNT_KEY = /^[1-9]\d{0,8}$/;
const isAccountNumber = n => (typeof n === 'number' || typeof n === 'string') && ACCOUNT_KEY.test(String(n));
function usersFromRaw(raw) {
  if (!raw || typeof raw !== 'object') return [];
  return Object.entries(raw)
    .filter(([k, u]) => ACCOUNT_KEY.test(k) && u && typeof u === 'object' && String(u.number) === k)
    .map(([, u]) => u);
}
function parentEmailFor(user, priv) { return String((priv && priv.parentEmail) || (user && user.parentEmail) || '').trim().toLowerCase(); }
async function parentCaller(req, env, corsHeaders, accessToken) {
  let body; try { body = await req.json(); } catch (e) { return { err: jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders) }; }
  let claims; try { claims = await verifyFirebaseIdToken(body && body.idToken, env); } catch (e) { return { err: jsonResp({ error: 'Sign in again' }, 401, corsHeaders) }; }
  if (!(await allowPerHour(env, accessToken, 'parent_routes', callerIp(req), 60))) return { err: jsonResp({ error: 'Too many requests' }, 429, corsHeaders) };
  if (claims.number !== OWNER_NUMBER) {
    try {
      if ((await readJson(env, accessToken, `users/${claims.number}/banned`)) === true || (await readJson(env, accessToken, `users/${claims.number}/deleted`)) === true) return { err: jsonResp({ error: 'Account is not available' }, 403, corsHeaders) };
    } catch (e) { return { err: jsonResp({ error: 'Could not check' }, 502, corsHeaders) }; }
  }
  try { if (await sessionEnded(env, accessToken, claims)) return { err: jsonResp({ error: 'Sign in again' }, 401, corsHeaders) }; }
  catch (e) { return { err: jsonResp({ error: 'Could not check' }, 502, corsHeaders) }; }
  return { body, claims, email: String(claims.email || '').trim().toLowerCase() };
}
// "Sign out everywhere": sessions that began before this moment are over.
async function sessionEnded(env, accessToken, claims) {
  const after = await readJson(env, accessToken, `sessions_after/${claims.number}`);
  return typeof after === 'number' && !(claims.auth_time >= after);
}
// Stops old sessions renewing, which is what cuts off database access.
async function endFirebaseSessions(env, accessToken, number, now) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/accounts:update`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ localId: 'u' + number, validSince: String(now) })
  });
  if (!r.ok) throw busy('sign-out');
}
async function handleSessionsRevoke(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const number = c.claims.number, now = Math.floor(Date.now() / 1000);
  try {
    await endFirebaseSessions(env, accessToken, number, now);
    await putJson(env, accessToken, `sessions_after/${number}`, now);
    // A lost device must not count as a known one in a recovery.
    await putJson(env, accessToken, `device_marks/${number}`, null);
    await putJson(env, accessToken, `signin_marks/${number}`, null);
    // Devices that were signed out stop getting alerts too.
    await putJson(env, accessToken, `push_subs/${number}`, null).catch(e => console.warn('push clear', e.message));
    return jsonResp({ ok: true }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not sign out your other devices. Please try again.' }, 502, corsHeaders); }
}
// Closed-app alerts (Web Push). The push carries no content at all: the browser
// shows a fixed "new message" line, so nothing private passes through the push service.
// push_subs/ is in no database rule, so only this Worker can read it.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;
const PUSH_DEVICES = 5, PUSH_PEOPLE = 8, PUSH_GAP_MS = 30 * 1000;
const b64uBytes = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function vapidKeys(env) {
  if (!env.VAPID_PRIVATE_JWK) return null;
  try {
    const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
    const raw = new Uint8Array([4, ...new Uint8Array(base64urlDecodeToBuffer(jwk.x)), ...new Uint8Array(base64urlDecodeToBuffer(jwk.y))]);
    return { jwk, publicKey: b64uBytes(raw) };
  } catch (e) { console.error('VAPID key unreadable'); return null; }
}
function handlePushKey(env, corsHeaders) {
  const keys = vapidKeys(env);
  return keys ? jsonResp({ key: keys.publicKey }, 200, corsHeaders) : jsonResp({ error: 'Alerts are not set up yet.' }, 503, corsHeaders);
}
async function pushCaller(req, env, corsHeaders, accessToken) {
  let body; try { body = await req.json(); } catch (e) { return { err: jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders) }; }
  let claims; try { claims = await verifyFirebaseIdToken(body && body.idToken, env); } catch (e) { return { err: jsonResp({ error: 'Sign in again' }, 401, corsHeaders) }; }
  const number = claims.number;
  if (!ACCOUNT_KEY.test(number)) return { err: jsonResp({ error: 'Sign in again' }, 401, corsHeaders) };
  if (!(await takeSlot(env, 'push_calls', number, 30, 60 * 1000))) return { err: jsonResp({ error: 'Too many requests' }, 429, corsHeaders) };
  if (await sessionEnded(env, accessToken, claims)) return { err: jsonResp({ error: 'Sign in again' }, 401, corsHeaders) };
  return { body, number };
}
function cleanQuiet(q) {
  const ok = n => Number.isInteger(n) && n >= 0 && n < 1440;
  return q && ok(q.from) && ok(q.to) && Number.isInteger(q.offset) && Math.abs(q.offset) <= 900 ? { from: q.from, to: q.to, offset: q.offset } : null;
}
function isQuietNow(q, now) {
  if (!q || q.from === q.to) return false;
  // offset is what Date.getTimezoneOffset() gave on that device: minutes behind UTC.
  const local = ((Math.floor(now / 60000) - q.offset) % 1440 + 1440) % 1440;
  return q.from < q.to ? local >= q.from && local < q.to : local >= q.from || local < q.to;
}
async function handlePushSubscribe(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await pushCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  // Account deletion: forget every device, this browser subscribed or not.
  if (c.body.all === true && c.body.off === true) {
    await putJson(env, accessToken, `push_subs/${c.number}`, null);
    return jsonResp({ ok: true }, 200, corsHeaders);
  }
  let url; try { url = new URL(c.body.endpoint); } catch (e) { url = null; }
  if (!url || url.protocol !== 'https:' || !PUSH_HOSTS.test(url.hostname) || url.port || String(c.body.endpoint).length > 1000) return jsonResp({ error: 'This browser\'s alert service isn\'t supported.' }, 400, corsHeaders);
  const id = (await sha256Hex(c.body.endpoint)).slice(0, 32);
  const all = (await readJson(env, accessToken, 'push_subs')) || {};
  // One browser belongs to whoever signed in on it last.
  for (const [number, entry] of Object.entries(all)) {
    if (number !== c.number && entry && entry.subs && entry.subs[id]) await putJson(env, accessToken, `push_subs/${number}/subs/${id}`, null);
  }
  const mine = { ...((all[c.number] || {}).subs || {}) };
  if (c.body.off === true) delete mine[id];
  else {
    const muted = Array.isArray(c.body.muted) ? c.body.muted.filter(k => typeof k === 'string' && /^[\w-]{1,80}$/.test(k)).slice(0, 200) : [];
    mine[id] = { endpoint: c.body.endpoint, at: Date.now(), muted, quiet: cleanQuiet(c.body.quiet) };
  }
  const keep = Object.entries(mine).sort((a, b) => b[1].at - a[1].at).slice(0, PUSH_DEVICES);
  await putJson(env, accessToken, `push_subs/${c.number}/subs`, keep.length ? Object.fromEntries(keep) : null);
  return jsonResp({ ok: true }, 200, corsHeaders);
}
async function sendPush(keys, endpoint) {
  const claim = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: ALLOWED_ORIGIN };
  const unsigned = b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT' })) + '.' + b64u(JSON.stringify(claim));
  const key = await crypto.subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  const r = await fetch(endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(5000),
    headers: { TTL: '86400', Urgency: 'high', Authorization: `vapid t=${unsigned}.${b64uBytes(sig)}, k=${keys.publicKey}` } });
  return r.status;
}
const numberList = v => Object.values(v || {}).map(String);
async function handlePushNotify(req, env, corsHeaders) {
  const keys = vapidKeys(env);
  if (!keys) return jsonResp({ error: 'Alerts are not set up yet.' }, 503, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await pushCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const chat = String(c.body.chat || '');
  if (!/^[\w-]{1,80}$/.test(chat)) return jsonResp({ error: 'Unknown chat' }, 400, corsHeaders);
  const members = await readJson(env, accessToken, `conversations/${chat}/memberSet`);
  if (!members || !members[c.number]) return jsonResp({ error: 'Not a member of this chat' }, 403, corsHeaders);
  if (await lockdownActive(env, accessToken)) return jsonResp({ sent: 0 }, 200, corsHeaders);
  const sender = (await readJson(env, accessToken, `users/${c.number}`)) || {};
  if (sender.banned === true || sender.deleted === true || sender.shadowMuted === true) return jsonResp({ sent: 0 }, 200, corsHeaders);
  const all = (await readJson(env, accessToken, 'push_subs')) || {};
  const now = Date.now();
  // Only people with a device signed up cost anything, which keeps under the request limit.
  const people = Object.keys(members).filter(n => n !== c.number && ACCOUNT_KEY.test(n) && all[n] && all[n].subs && !(now - all[n].last < PUSH_GAP_MS)).slice(0, PUSH_PEOPLE);
  let sent = 0;
  for (const number of people) {
    try {
      const devices = Object.entries(all[number].subs).filter(([, d]) => d && !(d.muted || []).includes(chat) && !isQuietNow(d.quiet, now));
      if (!devices.length) continue;
      const user = (await readJson(env, accessToken, `users/${number}`)) || {};
      // An account deleted by an admin never gets to clear its own record.
      if (user.deleted === true) { await putJson(env, accessToken, `push_subs/${number}`, null); continue; }
      if (user.banned === true) continue;
      if ([user.blocked, user.blockedMessages].some(l => numberList(l).includes(c.number)) || [sender.blocked, sender.blockedMessages].some(l => numberList(l).includes(number))) continue;
      await putJson(env, accessToken, `push_subs/${number}/last`, now);
      for (const [id, d] of devices.slice(0, 2)) {
        const status = await sendPush(keys, d.endpoint);
        if (status === 404 || status === 410) await putJson(env, accessToken, `push_subs/${number}/subs/${id}`, null);
        else if (status < 300) sent++;
      }
    } catch (e) { console.warn('push', e.message); }
  }
  return jsonResp({ sent }, 200, corsHeaders);
}
async function handleParentPending(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  let users, privs;
  try { users = usersFromRaw(await readJson(env, accessToken, 'users')); privs = (await readJson(env, accessToken, 'users_private')) || {}; }
  catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  const waitingFor = email => !email ? [] : users
    .filter(u => String(u.number) !== c.claims.number && u.parentalConsentStatus === 'pending' && parentEmailFor(u, privs[u.number]) === email)
    .map(u => ({ number: u.number, name: u.name || '', accountTier: u.accountTier || '' }));
  // A parent who has just proved a mailbox sees that mailbox's children.
  if (c.body.googleCredential || c.body.otpChallenge) {
    const proven = (await googleEmail(c.body.googleCredential)) || (await otpEmail(env, c.body));
    if (!proven) return jsonResp({ error: 'Confirm your email with the code we send', needProof: true }, 403, corsHeaders);
    return jsonResp({ children: waitingFor(proven) }, 200, corsHeaders);
  }
  const children = waitingFor(c.email);
  if (children.length) return jsonResp({ children }, 200, corsHeaders);
  // Most sign-in tokens carry no email now. The private record's address is the
  // account's own claim, so it only earns a prompt to prove it, never a name.
  const claimed = cleanEmail((privs[c.claims.number] || {}).email);
  return jsonResp({ children: [], needProof: waitingFor(claimed).length > 0 }, 200, corsHeaders);
}
// The accounts a parent looks after: child profiles they made and teens who linked them. Numbers only.
async function handleParentChildren(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const mine = v => v !== undefined && v !== null && String(v) === c.claims.number;
  try {
    const children = usersFromRaw(await readJson(env, accessToken, 'users')).filter(u => !u.deleted && (mine(u.linkedParent) || mine(u.childOf))).map(u => Number(u.number));
    return jsonResp({ children }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
}
// A parental PIN is kept where only the server can read it, and only the server checks it.
async function parentPinHash(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), { name: 'PBKDF2' }, false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function isAdult(birthdate) {
  const born = new Date(String(birthdate || '') + 'T00:00:00Z');
  born.setUTCFullYear(born.getUTCFullYear() + 18);
  return born.getTime() <= Date.now();
}
// The saved age group counts only when no birth date is on file. A child profile is never an adult.
async function isAdultAccount(env, accessToken, number, known) {
  const u = known || await readJson(env, accessToken, `users/${number}`);
  if (!u || u.childOf || u.linkedParent || ['pending', 'denied'].includes(u.parentalConsentStatus)) return false;
  const born = (await readJson(env, accessToken, `users_private/${number}/birthdate`)) || u.birthdate;
  return born ? isAdult(born) : ['adult', 'elderly'].includes(u.accountTier);
}
async function handleParentLink(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const child = Number(c.claims.number), parent = Number(c.body.parentNumber), pin = String(c.body.pin || '');
  if (!Number.isInteger(parent) || parent < 1 || parent === child || !/^\d{4,8}$/.test(pin)) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  try {
    const me = await readJson(env, accessToken, `users/${child}`);
    const other = await readJson(env, accessToken, `users/${parent}`);
    if (!me || !other || other.deleted || other.banned) return jsonResp({ error: 'No account found' }, 404, corsHeaders);
    if (me.linkedParent) return jsonResp({ error: 'Already linked' }, 409, corsHeaders);
    // The parent agrees by typing their password. Tries count as sign-in tries on that account.
    if (typeof c.body.password !== 'string' || !c.body.password) return jsonResp({ error: 'The parent\'s password is needed', wrongPassword: true }, 403, corsHeaders);
    const tries = await takeSignInTry(env, accessToken, clientIp(req), String(parent));
    if (!tries) return jsonResp({ error: 'Too many tries' }, 429, corsHeaders);
    await addPrivatePassword(other, parent, env, accessToken);
    if (!await verifyMintProof(other, { password: c.body.password }, env)) return jsonResp({ error: 'That password is incorrect', wrongPassword: true }, 403, corsHeaders);
    await tries.handBack();
    if (!await isAdultAccount(env, accessToken, parent, other)) return jsonResp({ error: 'Not 18 or older', notAdult: true }, 403, corsHeaders);
    const salt = crypto.randomUUID();
    await putJson(env, accessToken, `parent_pins/${child}`, { salt, hash: await parentPinHash(pin, salt) });
    await patchJson(env, accessToken, `users/${child}`, { linkedParent: parent, parentalPin: null });
    return jsonResp({ ok: true }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not save' }, 502, corsHeaders); }
}
// Ends a link the account made itself: with the PIN, or once the account holder is 18.
async function handleParentUnlink(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const child = Number(c.claims.number);
  try {
    const me = await readJson(env, accessToken, `users/${child}`);
    if (!me || !me.linkedParent) return jsonResp({ error: 'Not linked' }, 409, corsHeaders);
    if (c.body.expired === true) {
      const bd = (await readJson(env, accessToken, `users_private/${child}/birthdate`)) || me.birthdate;
      if (!isAdult(bd)) return jsonResp({ error: 'Still under 18' }, 403, corsHeaders);
    } else {
      if (!(await takeSlot(env, 'parent_pin', String(child), 5, 5 * 60 * 1000))) return jsonResp({ error: 'Too many tries' }, 429, corsHeaders);
      const kept = await readJson(env, accessToken, `parent_pins/${child}`);
      let right = false;
      if (kept) right = await parentPinHash(String(c.body.pin || ''), kept.salt) === kept.hash;
      // Links made before this route: the hash is still on the account record.
      else if (me.parentalPin) right = await verifyPasswordHash(String(me.parentalPin).startsWith('v3$') ? String(c.body.derived || '') : String(c.body.pin || ''), me.parentalPin);
      if (!right) return jsonResp({ error: 'That PIN is incorrect', wrongPin: true }, 403, corsHeaders);
    }
    await patchJson(env, accessToken, `users/${child}`, { linkedParent: null, parentalPin: null, restrictions: null });
    await putJson(env, accessToken, `parent_pins/${child}`, null);
    return jsonResp({ ok: true }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not save' }, 502, corsHeaders); }
}
async function handleParentDecide(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const child = Number(c.body.childNumber), decision = c.body.decision;
  if (!Number.isInteger(child) || child < 1 || (decision !== 'approved' && decision !== 'denied')) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  if (String(child) === c.claims.number) return jsonResp({ error: 'Not the registered parent' }, 403, corsHeaders);
  const proven = (await googleEmail(c.body.googleCredential)) || (await otpEmail(env, c.body));
  if (!proven) return jsonResp({ error: 'Confirm your email with the code we send', needProof: true }, 403, corsHeaders);
  let user, priv;
  try { user = await readJson(env, accessToken, `users/${child}`); priv = await readJson(env, accessToken, `users_private/${child}`); }
  catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  if (!user || parentEmailFor(user, priv) !== proven) return jsonResp({ error: 'Not the registered parent' }, 403, corsHeaders);
  if (user.parentalConsentStatus !== 'pending') return jsonResp({ error: 'Already decided' }, 409, corsHeaders);
  if (decision === 'approved') {
    try { if (!await isAdultAccount(env, accessToken, c.claims.number)) return jsonResp({ error: 'Only an account verified as 18 or older can approve this', notAdult: true }, 403, corsHeaders); }
    catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
  }
  const put = (field, value) => fetch(`${dbBaseUrl(env)}/users/${child}/${field}.json?access_token=${accessToken}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  if (decision === 'approved') { const r1 = await put('parentNumber', Number(c.claims.number)); if (!r1.ok) return jsonResp({ error: 'Could not save' }, 502, corsHeaders); }
  const r2 = await put('parentalConsentStatus', decision);
  if (!r2.ok) return jsonResp({ error: 'Could not save' }, 502, corsHeaders);
  return jsonResp({ ok: true }, 200, corsHeaders);
}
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

const MASS_REPORT_WINDOW_MS = 60 * 60 * 1000;
const MASS_REPORT_THRESHOLD = 3;
const MASS_REPORT_CHECKS_PER_HOUR = 30;
async function allowPerHour(env, accessToken, bucket, ip, limit) {
  if (!ip) return true;
  return takeSlot(env, bucket, netOf(ip), limit, HOUR_MS);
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

async function addPrivatePasskeys(user, number, env, accessToken) {
  if (!user || (Array.isArray(user.passkeys) && user.passkeys.length)) return;
  const raw = await readJson(env, accessToken, `users_private/${encodeURIComponent(number)}/passkeys`);
  const list = (Array.isArray(raw) ? raw : Object.values(raw || {})).filter(Boolean);
  if (list.length) user.passkeys = list;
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
  if (!user || user.banned || user.deleted) return jsonResp({ credentialIds: [] }, 200, corsHeaders);
  await addPrivatePasskeys(user, number, env, accessToken);
  const list = Array.isArray(user.passkeys) ? user.passkeys : Object.values(user.passkeys || {});
  return jsonResp({ credentialIds: list.filter(p => p && typeof p.id === 'string').map(p => p.id) }, 200, corsHeaders);
}

// The app tells the account holder that someone has been guessing. Written once per five minutes.
async function noteLockout(env, accessToken, number) {
  try {
    if (!await takeSlot(env, 'lockout_note', number, 1, 5 * 60 * 1000)) return;
    if (!(await readJson(env, accessToken, `users/${number}/number`))) return;
    await putJson(env, accessToken, `users/${number}/lastLockoutAt`, Date.now());
  } catch (e) {}
}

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
async function totpMatchStep(secretB32, code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const step = Math.floor(Date.now() / 1000 / 30);
  let matched = null;
  for (const drift of [0, -1, 1]) { if ((await totpCodeAt(secretB32, step + drift)) === code) matched = step + drift; }
  return matched;
}
async function verifyTotpCode(secretB32, code) { return (await totpMatchStep(secretB32, code)) !== null; }
async function checkTwoFactor(user, number, body, env, accessToken) {
  const usesPasskey = !(typeof body.googleCredential === 'string' && body.googleCredential) && body.passkeyAssertion && typeof body.passkeyAssertion === 'object';
  if (!user || !user.totpEnabled || usesPasskey) return { required: false, ok: true };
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
    try {
      const d = await fetch(codeUrl, { method: 'DELETE', headers: etag ? { 'if-match': etag } : {} });
      if (!d.ok) return { required: true, ok: false, wrongCode: true, via: 'backup' };
    } catch (e) { return { required: true, ok: false, wrongCode: true, via: 'backup' }; }
    return { required: true, ok: true, via: 'backup' };
  }
  let secret = user.totpSecret;
  if (!secret) {
    const r = await fetch(`${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/totpSecret.json?access_token=${accessToken}`);
    if (!r.ok) throw new Error('could not read the second step');
    secret = await r.json();
  }
  const token = body.trustedDeviceToken, missing = !secret || typeof secret !== 'string';
  if (!(body.check2fa === true && body.totpCode) && typeof token === 'string' && token && Array.isArray(user.trustedDevices)) {
    const hash = await sha256Hex(token);
    if (user.trustedDevices.some(d => d && d.hash === hash && d.expiresAt > Date.now())) return { required: true, ok: true, via: 'trusted', ...(missing ? { redo: true } : {}) };
  }
  if (missing) return emailInstead(env, accessToken, number, body);
  if (typeof body.totpCode !== 'string' || !body.totpCode) return { required: true, ok: false, wrongCode: false };
  const step = await totpMatchStep(secret, body.totpCode);
  const stepUrl = `${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/totpLastStep.json?access_token=${accessToken}`;
  let last = -1, etag = null;
  const sr = await fetch(stepUrl, { headers: { 'X-Firebase-ETag': 'true' } });
  if (!sr.ok) throw new Error('could not read the second step');
  etag = sr.headers.get('ETag');
  { const v = await sr.json(); if (typeof v === 'number') last = v; }
  let ok = step !== null && step > last;
  if (ok) {
    // Written only if nobody used a code since the read, so two requests cannot share one.
    const w = await fetch(stepUrl, { method: 'PUT', headers: etag ? { 'Content-Type': 'application/json', 'if-match': etag } : { 'Content-Type': 'application/json' }, body: JSON.stringify(step) });
    ok = w.ok;
  }
  return { required: true, ok, wrongCode: !ok, via: 'code' };
}

// Two-factor is on, but its secret is gone, so no authenticator code can be right. A code emailed to the
// address this server saw confirmed takes its place. Without such an address nothing is left to ask for, and
// refusing would shut the owner out for good. Either way the app says to set two-factor up again.
async function emailInstead(env, accessToken, number, body) {
  const email = cleanEmail(((await readJson(env, accessToken, `account_proofs/${number}`)) || {}).email);
  if (!email) return { required: false, ok: true, redo: true };
  const use = 'twofa:' + number, path = `twofa_mail/${number}`, sent = await readJson(env, accessToken, path), mailed = maskEmail(email);
  // A code typed before any was sent came from the authenticator: send one instead of calling it wrong.
  if (sent && typeof body.totpCode === 'string' && body.totpCode) {
    const ok = (await otpEmail(env, { otpChallenge: sent.challenge, otpCode: body.totpCode }, use)) === email;
    if (ok) await putJson(env, accessToken, path, null);
    return { required: true, ok, wrongCode: !ok, via: 'email', mailed, redo: true };
  }
  if (!sent || Date.now() - sent.at > 2 * 60 * 1000) {
    if (!await takeSlot(env, 'twofa_mail', String(number), 5, DAY_MS) || !await takeSlot(env, 'otp_day', 'accounts', Number(env.OTP_PER_DAY) || 100, DAY_MS)) throw new Error('too many codes');
    const m = await mailCode(env, email, use);
    if (m.error) throw new Error('the code was not sent');
    await putJson(env, accessToken, path, { challenge: m.challenge, at: Date.now() });
  }
  return { required: true, ok: false, wrongCode: false, mailed };
}

// A failed read throws: "could not check" must never read as "wrong password".
async function addPrivatePassword(user, number, env, accessToken) {
  if (!user || user.pwd) return;
  if (!(user.createdAt >= PRIVATE_PASSWORDS_SINCE) && (await readJson(env, accessToken, `migration/pwd_moved/${encodeURIComponent(number)}`)) !== true) return;
  const pwd = await readJson(env, accessToken, `users_private/${encodeURIComponent(number)}/pwd`);
  if (typeof pwd === 'string') user.pwd = pwd;
}

async function addPrivateSecQuestions(user, number, env, accessToken) {
  if (!user) return;
  const q = await readJson(env, accessToken, `users_private/${number}/secQuestions`);
  if (Array.isArray(q) && q.length === 2) user.secQuestions = q;
}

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
  if (!/^[1-9]\d{3,4}$/.test(String(number)) || String(number) === OWNER_NUMBER) {
    return jsonResp({ error: 'That number is not available.' }, 409, corsHeaders);
  }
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
  if (pwdHash.length > 200) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  if (!await isHuman(req, env, body.human)) return jsonResp({ error: 'Please complete the check that you are human, then try again.', reason: 'human' }, 403, corsHeaders);
  // Google's own signature decides which Google account this is, not what the page says.
  let google = null;
  if (typeof body.googleCredential === 'string' && body.googleCredential) {
    try { google = await verifyGoogleIdToken(body.googleCredential); }
    catch (e) { return jsonResp({ error: 'Google sign-in has expired. Please try again.' }, 401, corsHeaders); }
  }
  const email = String(body.email || '').trim().toLowerCase().slice(0, 254), googleSub = google ? google.sub : String(body.googleSub || '').slice(0, 64);
  const provenEmail = !!google && google.email_verified === true && cleanEmail(google.email) === cleanEmail(email) && !!cleanEmail(email);
  try {
    const who = { deviceId: validDeviceId(body.deviceId) ? body.deviceId : undefined, ip: callerIp(req) };
    if (v2On(env)) { who.emailHash = await emailHashOf(email); who.clue = await clueOf(req, body); }
    const now = Date.now();
    if ((await readBlacklist(env, accessToken)).some(b => entryBlocks(b, who, env, now))) return jsonResp({ error: 'Sign-up is not available on this device.' }, 403, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not check. Please try again.' }, 502, corsHeaders); }
  if (email || googleSub) {
    const all = usersFromRaw(await readJson(env, accessToken, 'users'));
    const privs = email ? Object.values((await readJson(env, accessToken, 'users_private')) || {}) : [];
    const proofs = provenEmail ? Object.values((await readJson(env, accessToken, 'account_proofs')) || {}) : [];
    // An address somebody only typed in does not keep out the person who has proved it is theirs.
    if (email && (provenEmail ? proofs : all.concat(privs)).some(u => u && String(u.email || '').trim().toLowerCase() === email)) return jsonResp({ error: 'That email already has an account.', reason: 'email' }, 409, corsHeaders);
    if (googleSub && (google ? await googleLinkOf(env, accessToken, googleSub, all) !== null : all.some(u => u && u.googleSub === googleSub))) return jsonResp({ error: 'That Google account is already linked.', reason: 'google' }, 409, corsHeaders);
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
    body: JSON.stringify({ number: Number(number), createdAt, ...(google ? { googleSub, googleEmail: cleanEmail(google.email) || '' } : {}), ...(provenEmail ? { emailVerified: true } : {}) })
  });
  if (!write.ok) {
    return jsonResp({ error: 'That number is already in use.' }, write.status === 412 ? 409 : 502, corsHeaders);
  }
  const pwdUrl = `${dbBaseUrl(env)}/users_private/${encodeURIComponent(number)}/pwd.json?access_token=${accessToken}`;
  const pwdWrite = await fetch(pwdUrl, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pwdHash)
  });
  if (!pwdWrite.ok) {
    await fetch(userUrl, { method: 'DELETE' }).catch(()=>{});
    return jsonResp({ error: 'Could not finish sign-up. Please try again.' }, 502, corsHeaders);
  }
  try {
    if (cleanEmail(email)) await putJson(env, accessToken, `users_private/${number}/email`, email);
    if (provenEmail) await patchJson(env, accessToken, `account_proofs/${number}`, { email, emailAt: createdAt });
    if (google) await keepGoogleLink(env, accessToken, googleSub, String(number));
  } catch (e) { console.warn('sign-up extras', e.message); } // the account works; these can be set again later
  return jsonResp({ ok: true, createdAt, saved: true, confirmed: provenEmail }, 200, corsHeaders);
}

// -- PROOFS -------------------------------------------------------------------
// account_proofs/<number> and google_links/<hash> are in no database rule, so only this Worker reads or
// writes them. An email or Google id on an account record is a claim; these say which claims were proved.
const ACCOUNT_FRESH_S = 15 * 60;
const googleKey = async sub => (await sha256Hex('scb-google:' + sub)).slice(0, 40);
async function keepGoogleLink(env, accessToken, sub, number) {
  const path = `google_links/${await googleKey(sub)}`;
  if (String(await readJson(env, accessToken, path)) !== String(number)) await putJson(env, accessToken, path, Number(number));
}
// The account a Google id belongs to: null for none, 'many' when nobody has proved which.
async function googleLinkOf(env, accessToken, sub, users) {
  const hits = users.filter(u => u.googleSub && u.googleSub === sub).map(u => Number(u.number));
  const proved = Number(await readJson(env, accessToken, `google_links/${await googleKey(sub)}`));
  if (hits.includes(proved)) return proved;
  return hits.length > 1 ? 'many' : hits.length ? hits[0] : null;
}
// Google vouches for an address: if it is the one on file, or none is, that address is confirmed.
async function confirmByGoogle(env, accessToken, n, g) {
  const email = g.email_verified === true ? cleanEmail(g.email) : null;
  if (!email) return false;
  const proofs = (await readJson(env, accessToken, 'account_proofs')) || {};
  if (proofs[n] && cleanEmail(proofs[n].email) === email) return true;
  const saved = cleanEmail(await readJson(env, accessToken, `users_private/${n}/email`)) || cleanEmail(await readJson(env, accessToken, `users/${n}/email`));
  if ((saved && saved !== email) || Object.entries(proofs).some(([k, v]) => k !== String(n) && v && cleanEmail(v.email) === email)) return false;
  await putJson(env, accessToken, `users_private/${n}/email`, email);
  await patchJson(env, accessToken, `account_proofs/${n}`, { email, emailAt: Date.now() });
  await putJson(env, accessToken, `users/${n}/emailVerified`, true);
  return true;
}
async function isHuman(req, env, answer) {
  if (!env.TURNSTILE_SECRET) return true; // off until the key is added
  if (typeof answer !== 'string' || !answer || answer.length > 2048) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET); form.append('response', answer);
  if (callerIp(req)) form.append('remoteip', callerIp(req));
  let d;
  try { const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(8000) }); d = await r.json(); }
  catch (e) { throw busy('human check'); }
  return d.success === true && isAllowedOrigin('https://' + d.hostname);
}
const isFresh = claims => Date.now() / 1000 - (claims.auth_time || 0) < ACCOUNT_FRESH_S;
// Saves the account's own email. With an emailed code or Google's word for it, it is also marked as proved.
async function handleAccountEmail(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const n = c.claims.number;
  const tried = !!(c.body.googleCredential || c.body.otpChallenge);
  const proven = tried ? (await googleEmail(c.body.googleCredential)) || (await otpEmail(env, c.body)) : null;
  if (tried && !proven) return jsonResp({ error: 'That code is wrong or has expired.', needProof: true }, 403, corsHeaders);
  const email = proven || cleanEmail(c.body.email);
  if (!email) return jsonResp({ error: 'Enter a valid email address' }, 400, corsHeaders);
  const had = (await readJson(env, accessToken, `account_proofs/${n}`)) || {};
  const now = cleanEmail(await readJson(env, accessToken, `users_private/${n}/email`)) || cleanEmail(had.email) || cleanEmail(await readJson(env, accessToken, `users/${n}/email`));
  // Somebody holding an unlocked phone must not be able to move the account to their own address.
  if (now !== email && !isFresh(c.claims)) return jsonResp({ error: 'Sign in again to change your email', stale: true }, 403, corsHeaders);
  const proofs = (await readJson(env, accessToken, 'account_proofs')) || {};
  const others = o => Object.entries(o).some(([k, v]) => k !== n && ACCOUNT_KEY.test(k) && v && cleanEmail(v.email) === email);
  if (others(proofs)) return jsonResp({ error: 'That email is already used by another account', taken: true }, 409, corsHeaders);
  if (!proven && now !== email && (others((await readJson(env, accessToken, 'users_private')) || {}) || others((await readJson(env, accessToken, 'users')) || {}))) return jsonResp({ error: 'That email is already used by another account', taken: true }, 409, corsHeaders);
  await putJson(env, accessToken, `users_private/${n}/email`, email);
  if (proven) {
    if (cleanEmail(had.email) !== email || !had.emailAt) await patchJson(env, accessToken, `account_proofs/${n}`, { email, emailAt: Date.now() });
    await putJson(env, accessToken, `users/${n}/emailVerified`, true);
  } else if (had.email && cleanEmail(had.email) !== email) {
    await patchJson(env, accessToken, `account_proofs/${n}`, { email: null, emailAt: null });
    await putJson(env, accessToken, `users/${n}/emailVerified`, false);
  }
  return jsonResp({ ok: true, email, proved: !!proven || cleanEmail(had.email) === email }, 200, corsHeaders);
}
// Connects or disconnects the Google account Google itself vouches for.
async function handleAccountGoogle(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const n = c.claims.number;
  if (!isFresh(c.claims)) return jsonResp({ error: 'Sign in again first', stale: true }, 403, corsHeaders);
  const mine = (await readJson(env, accessToken, `users/${n}/googleSub`)) || null;
  if (c.body.off === true) {
    if (mine && Number(await readJson(env, accessToken, `google_links/${await googleKey(mine)}`)) === Number(n)) await putJson(env, accessToken, `google_links/${await googleKey(mine)}`, null);
    await patchJson(env, accessToken, `users/${n}`, { googleSub: null, googleEmail: null });
    return jsonResp({ ok: true }, 200, corsHeaders);
  }
  let g; try { g = await verifyGoogleIdToken(String(c.body.googleCredential || '')); } catch (e) { return jsonResp({ error: 'Google sign-in has expired. Please try again.' }, 401, corsHeaders); }
  if (mine && mine !== g.sub) return jsonResp({ error: 'A different Google account is already connected', other: true }, 409, corsHeaders);
  const key = `google_links/${await googleKey(g.sub)}`, holder = Number(await readJson(env, accessToken, key));
  if (holder && holder !== Number(n) && (await readJson(env, accessToken, `users/${holder}/googleSub`)) === g.sub) return jsonResp({ error: 'That Google account is connected to another account', taken: holder }, 409, corsHeaders);
  await patchJson(env, accessToken, `users/${n}`, { googleSub: g.sub, googleEmail: cleanEmail(g.email) || '' });
  await putJson(env, accessToken, key, Number(n));
  const confirmed = await confirmByGoogle(env, accessToken, n, g);
  return jsonResp({ ok: true, googleSub: g.sub, googleEmail: cleanEmail(g.email) || '', confirmed }, 200, corsHeaders);
}

// -- ACCOUNT RECOVERY ---------------------------------------------------------
// For someone with two-factor on who has lost the app and the backup codes. It never skips a step: the
// password is always needed, then an emailed code or a device the account has used with a code before,
// then a wait, then a new authenticator. recovery/, recovery_freeze/, recovery_stopped/ and device_marks/ are in no
// database rule, so only this Worker reads or writes them.
const DAY_MS = 24 * 60 * 60 * 1000;
const REC_DAYS = 7, REC_LONG_DAYS = 14, REC_EMAIL_DAYS = 30, REC_FREEZE_DAYS = 30, REC_KEEP_DAYS = 30;
const randomHex = bytes => _hex(crypto.getRandomValues(new Uint8Array(bytes)));
const isSecret = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
// A device that passed the code step gets a secret of its own. The device list on the account cannot do
// this job: the app writes it, and other members can read it.
// signin_marks/ holds a second, weaker kind: any finished sign-in gets one, and it only buys a separate try count.
async function markDevice(env, accessToken, n, old, node = 'device_marks') {
  const now = Date.now(), all = (await readJson(env, accessToken, `${node}/${n}`)) || {};
  const hash = isSecret(old) ? await sha256Hex(old) : null, known = !!(hash && all[hash]);
  const mark = known ? old : randomHex(32);
  if (known && node === 'signin_marks' && now - all[hash].at < 7 * DAY_MS) return mark; // no need to save it every time
  all[known ? hash : await sha256Hex(mark)] = { at: now };
  await putJson(env, accessToken, `${node}/${n}`, Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 10)));
  return mark;
}
async function openRecovery(env, accessToken, n) {
  const rec = await readJson(env, accessToken, `recovery/${n}`);
  if (!rec || !rec.id || !rec.keyHash) return null;
  if (Date.now() > rec.expiresAt) { await putJson(env, accessToken, `recovery/${n}`, null); return null; }
  return rec;
}
// What still has to happen. A signed-in device that is in use has to say yes; if it stays silent (it may be
// the stolen phone), only the owner can let the request go on.
function recoveryState(rec) {
  const silent = !!rec.usedAt && !rec.deviceAt;
  const needOwner = !!rec.owner || silent;
  const ownerOk = !!rec.ownerAt && !(silent && rec.usedAt > rec.ownerAt);
  const waited = Date.now() >= rec.readyAt;
  return { at: rec.at, readyAt: rec.readyAt, expiresAt: rec.expiresAt, byEmail: !!rec.email, known: !!rec.known, deviceUsed: !!rec.usedAt, deviceOk: !!rec.deviceAt, needOwner, ownerOk, waited, go: waited && (!needOwner || ownerOk) };
}
const maskEmail = e => e.replace(/^(.)(.*)@/, (m, a, b) => a + (b ? '***' : '') + '@');
const isAdminRecord = (n, user) => String(n) === OWNER_NUMBER || !!(user && user.adminAccess);
// Who may ask, and what it takes. Returns { refuse } or { days, owner, email, emailAt, known }.
async function recoveryRoute(env, accessToken, n, user, mark) {
  if (isAdminRecord(n, user)) return { refuse: 'admin' };
  if (!user.totpEnabled) return { refuse: 'off' };
  const frozen = await readJson(env, accessToken, `recovery_freeze/${n}`);
  if (frozen && frozen.until > Date.now()) return { refuse: 'frozen', until: frozen.until };
  const proof = (await readJson(env, accessToken, `account_proofs/${n}`)) || {};
  const from = proof.email && proof.emailAt ? proof.emailAt + REC_EMAIL_DAYS * DAY_MS : 0;
  const email = from && Date.now() >= from ? cleanEmail(proof.email) : null;
  const known = isSecret(mark) && !!(await readJson(env, accessToken, `device_marks/${n}/${await sha256Hex(mark)}`));
  if (!email && !known) return { refuse: 'none', ...(from ? { emailFrom: from } : {}) };
  // After the owner signed every device out, nobody is left to object, so the owner has to agree too.
  const cleared = await readJson(env, accessToken, `recovery_stopped/${n}/signedOutAt`);
  const owner = !(email && known) || (!!cleared && Date.now() < cleared + REC_KEEP_DAYS * DAY_MS);
  return { days: email && known ? REC_DAYS : REC_LONG_DAYS, owner, email, emailAt: email ? proof.emailAt : null, known };
}
async function mailRecoveryCode(env, n, email, use, corsHeaders) {
  if (!await takeSlot(env, 'recovery_mail', n, 5, DAY_MS) || !await takeSlot(env, 'otp_day', 'accounts', Number(env.OTP_PER_DAY) || 100, DAY_MS)) return jsonResp({ error: 'Too many codes requested. Try again tomorrow.' }, 429, corsHeaders);
  const sent = await mailCode(env, email, use);
  return sent.error ? jsonResp({ error: 'The email could not be sent. Try again later.' }, 502, corsHeaders) : jsonResp({ ok: true, challenge: sent.challenge, email: maskEmail(email) }, 200, corsHeaders);
}
async function handleRecovery(req, env, corsHeaders, action) {
  const no = (status, error, more) => jsonResp({ error, ...more }, status, corsHeaders), yes = o => jsonResp({ ok: true, ...o }, 200, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (action === 'mine' || action === 'approve' || action === 'stop') return recoveryFromDevice(req, env, corsHeaders, accessToken, action);
  let body; try { body = await req.json(); } catch (e) { return no(400, 'Expected JSON body'); }
  const n = String(body && body.number);
  if (!isAccountNumber(n)) return no(400, 'Bad request');
  if (await lockdownActive(env, accessToken)) return no(503, 'SoCloudyBro is offline for safety. Please try again later.', { lockdown: true });
  const path = `recovery/${n}`;

  // The password is checked with the same limits as signing in. Security answers and Google do not replace it.
  const passwordOk = async () => {
    const tries = await takeSignInTry(env, accessToken, clientIp(req), n, { mark: body.signInMark });
    if (!tries) return { err: no(429, 'Too many attempts. Try again later.') };
    let user;
    try { user = await readJson(env, accessToken, `users/${n}`); await addPrivatePassword(user, n, env, accessToken); }
    catch (e) { await tries.handBack(); throw busy('account read'); }
    if (!user || typeof body.password !== 'string' || !await verifyMintProof(user, { password: body.password }, env)) return { err: no(401, 'Invalid credentials') };
    await tries.handBack();
    if (user.banned || user.deleted) return { err: no(403, 'Account is not available') };
    return { user };
  };

  if (action === 'start') {
    const p = await passwordOk(); if (p.err) return p.err;
    const route = await recoveryRoute(env, accessToken, n, p.user, body.deviceMark);
    if (route.refuse) return no(403, 'This account cannot be recovered this way', { reason: route.refuse, until: route.until, emailFrom: route.emailFrom });
    const use = 'recovery-start:' + n;
    if (body.send === true && route.email) return mailRecoveryCode(env, n, route.email, use, corsHeaders);
    if (body.begin !== true) return yes({ days: route.days, owner: route.owner, email: route.email ? maskEmail(route.email) : null, known: route.known, open: !!(await openRecovery(env, accessToken, n)) });
    if (route.email && (await otpEmail(env, body, use)) !== route.email) return no(403, 'That code is wrong or has expired.', { reason: 'code' });
    if (!await takeSlot(env, 'recovery_open', n, 3, 7 * DAY_MS)) return no(429, 'Too many requests this week. Try again later.');
    const key = randomHex(32), now = Date.now(), readyAt = now + route.days * DAY_MS;
    const from = req.headers.get('CF-IPCountry') || '';
    const rec = { id: randomHex(8), keyHash: await sha256Hex(key), at: now, readyAt, expiresAt: readyAt + REC_KEEP_DAYS * DAY_MS, owner: route.owner, known: route.known, ...(route.known ? { mark: await sha256Hex(body.deviceMark) } : {}), ...(route.email ? { email: route.email, emailAt: route.emailAt } : {}), ...(/^[A-Z]{2}$/.test(from) ? { from } : {}) };
    await putJson(env, accessToken, path, rec); // replaces an older request, and its waiting time
    return yes({ key, state: recoveryState(rec) });
  }

  // Everything after this is for the device that started the request.
  if (!await takeSlot(env, 'recovery_ip', clientIp(req), 120, HOUR_MS)) return no(429, 'Too many attempts. Try again later.');
  const read = await fetch(`${dbBaseUrl(env)}/${path}.json?access_token=${accessToken}`, { headers: { 'X-Firebase-ETag': 'true' } });
  if (!read.ok) throw busy('read failed: recovery');
  const etag = read.headers.get('ETag'), rec = await read.json();
  if (!rec || !rec.id || !isSecret(body.key) || !(await safeEqual(await sha256Hex(body.key), rec.keyHash || '')) || Date.now() > rec.expiresAt) {
    const s = isSecret(body.key) ? await readJson(env, accessToken, `recovery_stopped/${n}`) : null;
    const mine = !!s && Date.now() < (s.signedOutAt || s.stoppedAt) + REC_KEEP_DAYS * DAY_MS && await safeEqual(await sha256Hex(body.key), s.keyHash || '');
    return no(404, 'This request has ended', { reason: 'gone', ...(mine ? { stopped: true, signedOut: !s.id } : {}) });
  }
  const state = recoveryState(rec);
  if (action === 'state') return yes({ state });
  if (action === 'withdraw') { await putJson(env, accessToken, path, null); return yes(); }
  if (!state.go) return no(403, 'It is not time yet', { reason: 'wait', state });
  const end = async reason => { await putJson(env, accessToken, path, null); return no(403, 'This request has ended', { reason }); };
  const user = await readJson(env, accessToken, `users/${n}`);
  if (!user || user.banned || user.deleted || isAdminRecord(n, user)) return end('gone');
  if (!user.totpEnabled) return end('off');
  if (rec.email) {
    const proof = (await readJson(env, accessToken, `account_proofs/${n}`)) || {};
    if (cleanEmail(proof.email) !== rec.email || proof.emailAt !== rec.emailAt) return end('email');
  }
  const use = 'recovery-end:' + rec.id;
  if (action === 'code') return rec.email ? mailRecoveryCode(env, n, rec.email, use, corsHeaders) : no(400, 'Bad request');
  if (action === 'setup') {
    if (rec.email && (await otpEmail(env, body, use)) !== rec.email) return no(403, 'That code is wrong or has expired.', { reason: 'code' });
    const secret = newTotpSecret();
    await patchJson(env, accessToken, path, { secret, setupUntil: Date.now() + HOUR_MS });
    return yes({ secret });
  }
  if (action !== 'finish') return no(404, 'Not found');

  if (!rec.secret || !(rec.setupUntil > Date.now())) return no(403, 'Please start the last step again', { reason: 'setup' });
  const newPwd = body.newPwdHash;
  if (typeof newPwd !== 'string' || newPwd.length > 200 || !/^v3\$/.test(newPwd)) return no(400, 'Bad request');
  const p = await passwordOk(); if (p.err) return p.err;
  if (!await takeSlot(env, 'recovery_code', rec.id, 10, HOUR_MS)) return no(429, 'Too many attempts. Try again later.');
  const step = await totpMatchStep(rec.secret, body.totpCode);
  if (step === null) return no(403, 'Incorrect code', { reason: 'totp' });
  // Written only if nobody stopped or finished the request since it was read.
  const claim = await fetch(`${dbBaseUrl(env)}/${path}.json?access_token=${accessToken}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...(etag ? { 'if-match': etag } : {}) }, body: JSON.stringify({ ...rec, usedStep: step }) });
  if (claim.status === 412) return no(409, 'This request has changed. Please look again.', { reason: 'changed' });
  if (!claim.ok) throw busy('write failed: recovery');
  const codes = [], hashes = {};
  while (codes.length < 10) { const c = newBackupCode(); if (!codes.includes(c)) { codes.push(c); hashes[await sha256Hex('scb-backup:' + n + ':' + c.replace('-', ''))] = true; } }
  const mark = randomHex(32), now = Date.now();
  await endFirebaseSessions(env, accessToken, n, Math.floor(now / 1000));
  // One write, so the account never has the new password with the old second step, or none.
  const P = `users_private/${n}/`, U = `users/${n}/`;
  await patchRoot(env, accessToken, {
    [P + 'pwd']: newPwd, [P + 'totpSecret']: rec.secret, [P + 'totpLastStep']: step, [P + 'backupCodes']: hashes, [P + 'passkeys']: null, [P + 'trustedDevices']: null,
    ...(p.user.pwd && user.pwd ? { [U + 'pwd']: newPwd } : {}), [U + 'totpEnabled']: true, [U + 'totpSecret']: null, [U + 'passkeys']: null, [U + 'trustedDevices']: null, [U + 'mustChangePassword']: null,
    [`device_marks/${n}`]: { [await sha256Hex(mark)]: { at: now } }, [`sessions_after/${n}`]: Math.floor(now / 1000), [`push_subs/${n}`]: null, [path]: null, [`recovery_stopped/${n}`]: null,
    [`admin_site/audit_log/r${now}_${randomHex(3)}`]: { at: now, by: Number(n), action: 'account recovered', target: Number(n) },
  });
  const token = await mintFirebaseCustomToken(env.SERVICE_ACCOUNT_JSON, 'u' + n, { number: n, email: (user.email || '').toLowerCase() });
  return yes({ token, backupCodes: codes, deviceMark: mark });
}
// From a device that is still signed in.
async function recoveryFromDevice(req, env, corsHeaders, accessToken, action) {
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  const n = c.claims.number, rec = await openRecovery(env, accessToken, n), path = `recovery/${n}`;
  if (action === 'stop') {
    await putJson(env, accessToken, path, null);
    // Stopping is for any device. Blocking new requests takes a fresh sign-in, or a stolen phone could do it.
    const fresh = isFresh(c.claims), until = Date.now() + REC_FREEZE_DAYS * DAY_MS;
    // Kept so the owner can help if it was the thief who pressed it. Not after a fresh sign-in: that person had a code.
    if (rec && !fresh) {
      const signedOutAt = await readJson(env, accessToken, `recovery_stopped/${n}/signedOutAt`);
      await putJson(env, accessToken, `recovery_stopped/${n}`, { id: rec.id, keyHash: rec.keyHash, at: rec.at, stoppedAt: Date.now(), byEmail: !!rec.email, known: !!rec.known, ...(rec.mark ? { mark: rec.mark } : {}), ...(rec.from ? { from: rec.from } : {}), ...(signedOutAt ? { signedOutAt } : {}) });
    }
    if (fresh) { await putJson(env, accessToken, `recovery_stopped/${n}`, null); await putJson(env, accessToken, `recovery_freeze/${n}`, { until }); await putJson(env, accessToken, `users/${n}/mustChangePassword`, true); }
    return jsonResp({ ok: true, frozen: fresh, until: fresh ? until : null }, 200, corsHeaders);
  }
  // So the app can remind someone who has two-factor on but no way back in.
  const proof = action === 'mine' ? (await readJson(env, accessToken, `account_proofs/${n}`)) || {} : {};
  const back = action === 'mine' ? { emailAt: proof.emailAt || null, codes: Object.keys((await readJson(env, accessToken, `users_private/${n}/backupCodes`)) || {}).length } : {};
  if (!rec) return jsonResp({ ok: true, open: false, ...back }, 200, corsHeaders);
  if (action === 'approve') {
    if (!((c.claims.auth_time || 0) * 1000 < rec.at)) return jsonResp({ error: 'This device signed in after the request was made' }, 403, corsHeaders);
    await patchJson(env, accessToken, path, { deviceAt: Date.now() });
    return jsonResp({ ok: true }, 200, corsHeaders);
  }
  if (!rec.usedAt) await patchJson(env, accessToken, path, { usedAt: Date.now() });
  return jsonResp({ ok: true, open: true, at: rec.at, readyAt: rec.readyAt, from: rec.from || null, approved: !!rec.deviceAt, ...back }, 200, corsHeaders);
}
// The owner sees what is waiting for a yes. Nobody can change what a request takes or let a refused one in.
async function handleAdminRecovery(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  if (c.body.list === true) {
    const all = (await readJson(env, accessToken, 'recovery')) || {};
    const list = Object.entries(all).filter(([n, r]) => ACCOUNT_KEY.test(n) && r && r.id && Date.now() <= r.expiresAt).map(([n, r]) => ({ number: Number(n), id: r.id, from: r.from || null, ...recoveryState(r) }));
    const ended = (await readJson(env, accessToken, 'recovery_stopped')) || {};
    const stopped = Object.entries(ended).filter(([n, s]) => ACCOUNT_KEY.test(n) && s && s.id && Date.now() < s.stoppedAt + REC_KEEP_DAYS * DAY_MS).map(([n, s]) => ({ number: Number(n), id: s.id, at: s.at, stoppedAt: s.stoppedAt, from: s.from || null, byEmail: !!s.byEmail, known: !!s.known }));
    return jsonResp({ ok: true, list, stopped }, 200, corsHeaders);
  }
  if (c.body.signOut === true) return signOutForRecovery(env, corsHeaders, accessToken, c);
  const n = String(c.body.number), rec = isAccountNumber(n) ? await openRecovery(env, accessToken, n) : null;
  if (!rec || rec.id !== c.body.id) return jsonResp({ error: 'That request has ended' }, 404, corsHeaders);
  if (!(await devUnlocked(env, accessToken, c.claims))) return jsonResp({ error: 'Developer key needed', devKey: true }, 403, corsHeaders);
  const now = Date.now(), approve = c.body.approve === true;
  if (approve) await patchJson(env, accessToken, `recovery/${n}`, { ownerAt: now }); else await putJson(env, accessToken, `recovery/${n}`, null);
  await putJson(env, accessToken, `admin_site/audit_log/r${now}_${randomHex(3)}`, { at: now, by: Number(OWNER_NUMBER), action: approve ? 'approved account recovery' : 'refused account recovery', target: Number(n) });
  return jsonResp({ ok: true }, 200, corsHeaders);
}
// Someone holding a stolen, signed-in phone can stop every request. Once the owner has checked who is asking,
// this signs every device out. It lets nobody in: a new request takes everything it took before, and the owner's yes.
async function signOutForRecovery(env, corsHeaders, accessToken, c) {
  const n = String(c.body.number), s = isAccountNumber(n) ? await readJson(env, accessToken, `recovery_stopped/${n}`) : null;
  if (!s || !s.id || s.id !== c.body.id || Date.now() >= s.stoppedAt + REC_KEEP_DAYS * DAY_MS) return jsonResp({ error: 'That request is no longer waiting' }, 404, corsHeaders);
  if (!(await devUnlocked(env, accessToken, c.claims))) return jsonResp({ error: 'Developer key needed', devKey: true }, 403, corsHeaders);
  if (isAdminRecord(n, await readJson(env, accessToken, `users/${n}`))) return jsonResp({ error: 'Not for admin accounts' }, 403, corsHeaders);
  const now = Date.now(), at = Math.floor(now / 1000);
  // The device that asked stays a known one. The others may be the stolen phone.
  const mark = s.mark ? await readJson(env, accessToken, `device_marks/${n}/${s.mark}`) : null;
  await endFirebaseSessions(env, accessToken, n, at);
  await patchRoot(env, accessToken, {
    [`sessions_after/${n}`]: at, [`push_subs/${n}`]: null, [`signin_marks/${n}`]: null, [`device_marks/${n}`]: mark ? { [s.mark]: mark } : null,
    [`users_private/${n}/trustedDevices`]: null, [`users/${n}/trustedDevices`]: null,
    [`recovery_stopped/${n}`]: { keyHash: s.keyHash, signedOutAt: now },
    [`rate_limits/recovery_open/${await hmacHex(env, 'scb-rate-v1', n)}`]: null, // stopped requests used these up
    [`admin_site/audit_log/r${now}_${randomHex(3)}`]: { at: now, by: Number(OWNER_NUMBER), action: 'signed out every device for account recovery', target: Number(n) },
  });
  return jsonResp({ ok: true }, 200, corsHeaders);
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', BACKUP_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const pick = (chars, n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => chars[b & 31]).join('');
const newTotpSecret = () => pick(B32, 32);
const newBackupCode = () => pick(BACKUP_CHARS, 4) + '-' + pick(BACKUP_CHARS, 4);

async function handleHashParams(req, env, corsHeaders) {
  let body;
  try { body = await req.json(); } catch (e) {
    return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders);
  }
  const number = String(body && body.number);
  if (!ACCOUNT_KEY.test(number)) return jsonResp({ error: 'Missing number' }, 400, corsHeaders);
  if (!await takeSlot(env, 'params_ip', clientIp(req), 120, HOUR_MS)) {
    return jsonResp({ error: 'Too many attempts. Try again later.' }, 429, corsHeaders);
  }
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const userRes = await fetch(`${dbBaseUrl(env)}/users/${number}.json?access_token=${accessToken}`);
  if (!userRes.ok) return jsonResp({ error: 'Could not look up account' }, 502, corsHeaders);
  const user = await userRes.json();
  await addPrivatePassword(user, number, env, accessToken);
  await addPrivateSecQuestions(user, number, env, accessToken);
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

async function handleReport(req, env, corsHeaders) {
  if (!env.WEB3FORMS_ACCESS_KEY) {
    return jsonResp({ error: 'Report endpoint not configured. WEB3FORMS_ACCESS_KEY secret missing' }, 500, corsHeaders);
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

async function handleGiphy(req, env, corsHeaders) {
  if (!await takeSlot(env, 'giphy_ip', clientIp(req), 120, HOUR_MS)) {
    return jsonResp({ error: 'Too many requests. Try again later.' }, 429, corsHeaders);
  }
  // The Klipy key was saved as GIF_SCB. Without one, GIPHY is used.
  const klipyKey = env.KLIPY_KEY || env.GIF_SCB;
  if (!klipyKey && !env.GIPHY_KEY) {
    return jsonResp({ error: 'GIF search not configured' }, 500, corsHeaders);
  }
  const url = new URL(req.url);
  const endpoint = url.searchParams.get('endpoint') === 'search' ? 'search' : 'trending';
  const q = (url.searchParams.get('q') || '').slice(0, 200);
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '12', 10) || 12, 50);
  if (klipyKey) return klipyGifs(klipyKey, endpoint, q, limit, corsHeaders);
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

// -- GAME NEWS ----------------------------------------------------------------
// Steam's public search and news feeds, asked from here because browsers cannot.
// Nothing about the person is passed on, and answers are shared through the cache.
async function cachedJson(url, seconds) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const hit = cache && await cache.match(url);
  if (hit) return hit.json();
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('Steam ' + r.status);
  const data = await r.json();
  if (cache) await cache.put(url, new Response(JSON.stringify(data), { headers: { 'Cache-Control': 'max-age=' + seconds } }));
  return data;
}
// Games that are not on Steam. A timer saves their news in Firebase (game_news/),
// which no browser can read or write. A source that fails keeps its older items.
// Roblox entries here only keep a known game's id and name. Which Roblox games are covered is
// the monthly Top 30, and nothing else.
const GAME_SOURCES = [
  { id: 'candy-crush', name: 'Candy Crush Saga', apple: 553834731 },
  { id: 'subway-surfers', name: 'Subway Surfers', apple: 512939461 },
  { id: 'coin-master', name: 'Coin Master', apple: 406889139 },
  { id: 'clash-royale', name: 'Clash Royale', apple: 1053012308 },
  { id: 'clash-of-clans', name: 'Clash of Clans', apple: 529479190 },
  { id: 'pokemon-go', name: 'Pokémon GO', apple: 1094591345, igdb: 'Pokémon Go' },
  { id: 'genshin-impact', name: 'Genshin Impact', apple: 1517783697 },
  { id: 'free-fire', name: 'Free Fire', apple: 1300146617 },
  { id: 'honor-of-kings', name: 'Honor of Kings', apple: 1619254071 },
  { id: 'league-of-legends', name: 'League of Legends', riot: 'https://www.leagueoflegends.com' },
  { id: 'valorant', name: 'Valorant', riot: 'https://playvalorant.com' },
  { id: 'fortnite', name: 'Fortnite', fortnite: true },
  { id: 'blox-fruits', name: 'Blox Fruits (Roblox)', roblox: 994732206 },
  { id: 'playstation', name: 'PlayStation', feed: 'https://blog.playstation.com/feed/' },
  { id: 'xbox', name: 'Xbox', feed: 'https://news.xbox.com/en-us/feed/' },
  { id: 'world-of-warcraft', name: 'World of Warcraft', feed: 'https://www.wowhead.com/news/rss/all' },
  // Nintendo's own pages must not be read automatically (their robots file), so this comes from a wiki.
  { id: 'mario-kart-world', name: 'Mario Kart World', wiki: 'Mario_Kart_World_update_history',
    picture: 'https://assets.nintendo.com/image/upload/c_fill,w_1200/q_auto/f_auto/store/software/switch2/70010000095431/0485f410193ca12f92a2f615ea608bb437540f321bd05e464593c33fefa09bf2' },
  { id: 'mario-kart-8-deluxe', name: 'Mario Kart 8 Deluxe', wiki: 'Mario_Kart_8_Deluxe_update_history',
    picture: 'https://assets.nintendo.com/image/upload/c_fill,w_1200/q_auto/f_auto/store/software/switch/70010000000153/de697f487a36d802dd9a5ff0341f717c8486221f2f1219b675af37aca63bc453' },
  { id: 'super-mario-party-jamboree', name: 'Super Mario Party Jamboree', wiki: 'Super_Mario_Party_Jamboree_update_history',
    picture: 'https://assets.nintendo.com/image/upload/c_fill,w_1200/q_auto/f_auto/store/software/switch/70010000084608/ba0572bf9d840b03bf9958809943fb3c76c3adfd6d8f2704b0f1b766f8aa4027' },
  { id: 'super-mario-bros-wonder', name: 'Super Mario Bros. Wonder', wiki: 'Super_Mario_Bros._Wonder_update_history',
    picture: 'https://assets.nintendo.com/image/upload/c_fill,w_1200/q_auto/f_auto/store/software/switch/70010000068688/87e8aa5f1fdc950b88eae7d7c62ed185c8a6373c845090bbdb2e2cf039b38da1' },
  { id: 'super-mario-maker-2', name: 'Super Mario Maker 2', wiki: 'Super_Mario_Maker_2_update_history',
    picture: 'https://assets.nintendo.com/image/upload/c_fill,w_1200/q_auto/f_auto/store/software/switch/70010000018694/aac100206f1c50349fd2c48595e55603259ae60a4ab4eefc28e71f41efb78b97' },
  { id: 'donkey-kong-bananza', name: 'Donkey Kong Bananza', wiki: 'Donkey_Kong_Bananza_update_history',
    picture: 'https://assets.nintendo.com/image/upload/c_fill,w_1200/q_auto/f_auto/store/software/switch2/70010000096809/3c8219fbdcd3bdd0ebd6239cf32c651fe10f2157aa7730fcc6a7d96cd27460e5' },
  { id: 'teamfight-tactics', name: 'Teamfight Tactics', riot: 'https://teamfighttactics.leagueoflegends.com' },
  { id: 'wild-rift', name: 'League of Legends: Wild Rift', riot: 'https://wildrift.leagueoflegends.com' },
  { id: 'hytale', name: 'Hytale', feed: 'https://hytale.com/rss.xml',
    picture: 'https://hytale.com/images/logo.webp' },
  { id: 'adopt-me', name: 'Adopt Me! (Roblox)', roblox: 383310974 },
  { id: 'brookhaven', name: 'Brookhaven (Roblox)', roblox: 1686885941 },
  { id: 'grow-a-garden', name: 'Grow a Garden (Roblox)', roblox: 7436755782 },
  { id: 'pet-simulator-99', name: 'Pet Simulator 99 (Roblox)', roblox: 3317771874 },
  { id: 'doors', name: 'DOORS (Roblox)', roblox: 2440500124 },
  { id: 'blade-ball', name: 'Blade Ball (Roblox)', roblox: 4777817887 },
  { id: 'bee-swarm-simulator', name: 'Bee Swarm Simulator (Roblox)', roblox: 601130232 },
  { id: 'murder-mystery-2', name: 'Murder Mystery 2 (Roblox)', roblox: 66654135 },
  { id: 'jailbreak', name: 'Jailbreak (Roblox)', roblox: 245662005 },
  { id: 'arsenal', name: 'Arsenal (Roblox)', roblox: 111958650 },
  { id: 'tower-of-hell', name: 'Tower of Hell (Roblox)', roblox: 703124385 },
  { id: 'dress-to-impress', name: 'Dress To Impress (Roblox)', roblox: 5203828273 },
  { id: 'fisch', name: 'Fisch (Roblox)', roblox: 5750914919 },
  { id: 'dead-rails', name: 'Dead Rails (Roblox)', roblox: 7018190066 },
  { id: 'rivals', name: 'RIVALS (Roblox)', roblox: 6035872082 },
  { id: 'toilet-tower-defense', name: 'Toilet Tower Defense (Roblox)', roblox: 4778845442 },
  { id: 'bedwars', name: 'BedWars (Roblox)', roblox: 2619619496 },
  { id: 'da-hood', name: 'Da Hood (Roblox)', roblox: 1008451066 },
  { id: '99-nights-in-the-forest', name: '99 Nights in the Forest (Roblox)', roblox: 7326934954 },
  { id: 'steal-a-brainrot', name: 'Steal a Brainrot (Roblox)', roblox: 7709344486 },
  { id: 'blue-lock-rivals', name: 'Blue Lock Rivals (Roblox)', roblox: 6325068386 },
  { id: 'the-strongest-battlegrounds', name: 'The Strongest Battlegrounds (Roblox)', roblox: 3808081382 },
  { id: 'natural-disaster-survival', name: 'Natural Disaster Survival (Roblox)', roblox: 65241 },
  { id: 'work-at-a-pizza-place', name: 'Work at a Pizza Place (Roblox)', roblox: 47545 },
  { id: 'berry-avenue', name: 'Berry Avenue (Roblox)', roblox: 3240075297 },
  { id: 'flee-the-facility', name: 'Flee the Facility (Roblox)', roblox: 372226183 },
  { id: 'piggy', name: 'Piggy (Roblox)', roblox: 1516533665 },
  { id: 'anime-adventures', name: 'Anime Adventures (Roblox)', roblox: 3183403065 },
  { id: 'king-legacy', name: 'King Legacy (Roblox)', roblox: 1451439645 },
  { id: 'evade', name: 'Evade (Roblox)', roblox: 3647333358 },
  { id: 'forsaken', name: 'Forsaken (Roblox)', roblox: 6331902150 },
  { id: 'build-a-boat-for-treasure', name: 'Build A Boat For Treasure (Roblox)', roblox: 210851291 },
  { id: 'fling-things-and-people', name: 'Fling Things and People (Roblox)', roblox: 2668101271 },
  { id: 'welcome-to-bloxburg', name: 'Welcome to Bloxburg (Roblox)', roblox: 88070565 },
  { id: 'fish-it', name: 'Fish It (Roblox)', roblox: 6701277882 },
  { id: 'roblox-app', name: 'Roblox', apple: 431946152 },
  { id: 'gossip-harbor', name: 'Gossip Harbor', apple: 1623318294, igdb: 'Gossip Harbor: Merge Game' },
  { id: 'monopoly-go', name: 'MONOPOLY GO!', apple: 1621328561, igdb: 'Monopoly Go!' },
  { id: 'royal-match', name: 'Royal Match', apple: 1482155847 },
  { id: 'kingshot', name: 'Kingshot', apple: 6739554056 },
  { id: 'whiteout-survival', name: 'Whiteout Survival', apple: 6443575749 },
  { id: 'royal-kingdom', name: 'Royal Kingdom', apple: 1606549505 },
  { id: 'township', name: 'Township', apple: 638689075 },
  { id: 'last-war-survival', name: 'Last War: Survival', apple: 6448786147, igdb: 'Last War' },
  { id: 'gardenscapes', name: 'Gardenscapes', apple: 1105855019 },
  { id: 'toon-blast', name: 'Toon Blast', apple: 1176027022 },
  { id: 'match-factory', name: 'Match Factory!', apple: 6449094229 },
  { id: 'nyt-games-wordle', name: 'NYT Games: Wordle', apple: 307569751, igdb: 'Wordle' },
  { id: 'chess-com', name: 'Chess.com', apple: 329218549 },
  { id: 'fishdom', name: 'Fishdom', apple: 664575829 },
  { id: 'homescapes', name: 'Homescapes', apple: 1195621598 },
  { id: 'candy-crush-soda-saga', name: 'Candy Crush Soda Saga', apple: 850417475 },
  { id: 'call-of-duty-mobile', name: 'Call of Duty: Mobile', apple: 1287282214 },
  { id: 'pubg-mobile', name: 'PUBG Mobile', apple: 1330123889 },
  { id: 'dragon-ball-legends', name: 'Dragon Ball Legends', apple: 1358222641 },
  { id: 'dragon-ball-z-dokkan-battle', name: 'Dragon Ball Z Dokkan Battle', apple: 951627425, igdb: 'Dragon Ball Z: Dokkan Battle' },
  { id: 'toy-blast', name: 'Toy Blast', apple: 890378044 },
  { id: 'pokemon-tcg-pocket', name: 'Pokémon TCG Pocket', apple: 6479970832, igdb: 'Pokémon Trading Card Game Pocket' },
  { id: 'efootball', name: 'eFootball', apple: 1117270703 },
  { id: 'ea-sports-fc-mobile', name: 'EA SPORTS FC Mobile', apple: 1094930513, igdb: 'FC Mobile' },
  { id: 'minecraft', name: 'Minecraft', apple: 479516143 },
  { id: 'triple-match-3d', name: 'Triple Match 3D', apple: 1607122287 },
  { id: 'block-blast', name: 'Block Blast', apple: 1617391485 },
  { id: '8-ball-pool', name: '8 Ball Pool', apple: 543186831 },
  { id: 'sudoku-com', name: 'Sudoku.com', apple: 1193508329 },
  { id: 'wordscapes', name: 'Wordscapes', apple: 1207472156 },
  { id: 'brawl-stars', name: 'Brawl Stars', apple: 1229016807 },
  { id: 'evony', name: 'Evony', apple: 1098157959 },
  { id: 'magic-tiles-3', name: 'Magic Tiles 3', apple: 1443446174 },
  { id: 'paper-io-2', name: 'Paper.io 2', apple: 1423046460 },
  { id: 'mob-control', name: 'Mob Control', apple: 1562817072 },
  { id: 'merge-mansion', name: 'Merge Mansion', apple: 1484442152 },
  { id: 'travel-town', name: 'Travel Town', apple: 1521236603 },
  { id: 'dice-dreams', name: 'Dice Dreams', apple: 1484468651 },
  { id: 'color-block-jam', name: 'Color Block Jam', apple: 6504332779 },
];
const GAME_ITEMS = 5, GAME_BATCH = 10, ROBLOX_BATCH = 3, GAME_SHOTS = 6, GAME_TEXT = 8000, ROBLOX_TOP = 30;
const httpsUrl = u => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '');
function xmlText(s) {
  return String(s || '').replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d{1,6});/g, (m, n) => String.fromCodePoint(Math.min(Number(n), 0x10FFFF))).replace(/&amp;/g, '&');
}
// Super Mario Wiki text is CC BY-SA 4.0: the app shows the credit and a link beside it.
function wikiVersions(raw) {
  const parts = raw.split(/^===\s*(Ver\.[^=]*?)\s*===\s*$/m);
  const out = [];
  for (let i = parts.length - 2; i >= 1 && out.length < GAME_ITEMS; i -= 2) {
    const body = parts[i + 1].split(/^==[^=]/m)[0];
    const text = body.split('\n').filter(l => /^\*[^*]/.test(l)).join('\n')
      .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>|\{\{[^{}]*\}\}|'{2,}/g, ' ').replace(/(^|\s)\*(?=\S)/g, '\n• ')
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
    const date = (body.replace(/[\[\]]/g, '').match(/released on ([A-Z][a-z]+ \d{1,2}, \d{4})/) || [])[1];
    out.push({ title: parts[i], time: Date.parse(date + ' UTC'), text, credit: 'Super Mario Wiki' });
  }
  return out;
}
async function sourceText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'SCB-game-news' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('source ' + r.status);
  return r.text();
}
const sourceJson = async url => JSON.parse(await sourceText(url));
const bigNumber = n => (n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n));
const gameFacts = list => list.filter(Boolean).join(' · ');
// One request answers for many games; asking one at a time got some of them refused.
async function appleItems(games) {
  const found = (await sourceJson(ALLOWED_ORIGIN + '/api/appstore?ids=' + games.map(g => g.apple).join(','))).results;
  return games.map(g => {
    const a = found.find(r => r.trackId === g.apple);
    return [g, a ? [{ title: 'Version ' + a.version, url: a.trackViewUrl, time: Date.parse(a.currentVersionReleaseDate), text: a.releaseNotes,
      image: a.artworkUrl512 || a.artworkUrl100, images: (a.screenshotUrls || []).slice(0, GAME_SHOTS),
      facts: gameFacts([a.averageUserRating && '★ ' + a.averageUserRating.toFixed(1) + ' (' + bigNumber(a.userRatingCount || 0) + ' ratings)',
        a.genres && a.genres.filter(x => x !== 'Games')[0], a.fileSizeBytes && Math.round(a.fileSizeBytes / 1048576) + ' MB']) }] : []];
  });
}
// Roblox lists announcements oldest first, so ask only for recent ones: two months of them,
// or a year of them for a quiet game.
async function robloxEvents(universe, now = Date.now()) {
  for (const days of [60, 365]) {
    const base = 'https://apis.roblox.com/virtual-events/v1/universes/' + universe + '/virtual-events?limit=50&fromUtc=' + new Date(now - days * 86400000).toISOString();
    let list = [], cursor = '';
    for (let page = 0; page < 3; page++) {
      const d = await sourceJson(base + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      list = list.concat(d.data || []);
      cursor = d.nextPageCursor;
      if (!cursor) break;
    }
    list = list.filter(e => e && e.eventVisibility !== 'private' && e.eventStatus !== 'cancelled');
    if (list.length) return list.sort((a, b) => (Date.parse(b.createdUtc) || 0) - (Date.parse(a.createdUtc) || 0)).slice(0, GAME_ITEMS - 1);
  }
  return [];
}
// A Roblox game's post is the game itself, then the updates its developer announced.
async function robloxItems(games) {
  const ids = games.map(g => g.roblox).join(',');
  const found = (await sourceJson('https://games.roblox.com/v1/games?universeIds=' + ids)).data;
  const pictures = await sourceJson('https://thumbnails.roblox.com/v1/games/multiget/thumbnails?size=768x432&format=Png&countPerUniverse=' + GAME_SHOTS + '&universeIds=' + ids).catch(() => null);
  // A game whose announcements cannot be read still gets its own entry.
  const events = await Promise.all(games.map(g => robloxEvents(g.roblox).catch(() => [])));
  const mediaIds = events.flat().map(e => e.thumbnails && e.thumbnails[0] && e.thumbnails[0].mediaId).filter(Number.isInteger);
  const media = mediaIds.length ? await sourceJson('https://thumbnails.roblox.com/v1/assets?size=768x432&format=Png&assetIds=' + mediaIds.join(',')).catch(() => null) : null;
  const picture = e => ((((media && media.data) || []).find(m => m.targetId === ((e.thumbnails || [])[0] || {}).mediaId)) || {}).imageUrl;
  return games.map((g, n) => {
    const d = found.find(r => r.id === g.roblox);
    if (!d) return [g, []];
    const url = 'https://www.roblox.com/games/' + d.rootPlaceId;
    const shots = ((((pictures && pictures.data) || []).find(p => p.universeId === g.roblox) || {}).thumbnails || []).map(t => t.imageUrl).filter(Boolean);
    const about = { title: d.name, url, time: Date.parse(d.updated) || Date.now(), text: d.description, image: shots[0], images: shots.slice(1), about: true,
      facts: gameFacts([d.playing >= 0 && bigNumber(d.playing) + ' playing', d.visits && bigNumber(d.visits) + ' visits',
        d.favoritedCount && bigNumber(d.favoritedCount) + ' favourites', d.genre_l1 || d.genre]) };
    return [g, [about, ...events[n].map(e => ({ title: e.displayTitle || e.title, url, time: Date.parse(e.createdUtc) || Date.parse(e.eventTime && e.eventTime.startUtc),
      text: e.displayDescription || e.description, image: picture(e) }))]];
  });
}
// Roblox's own "top playing now" list, read once a month. Games rated for adults are left out,
// because children use this app.
async function robloxTop(now) {
  const list = (await sourceJson('https://apis.roblox.com/explore-api/v1/get-sort-content?sessionId=scb&sortId=top-playing-now')).games || [];
  const games = list.filter(x => x && !x.isSponsored && Number.isInteger(x.universeId) && x.contentMaturity !== 'restricted').slice(0, ROBLOX_TOP).map(x => {
    const known = GAME_SOURCES.find(g => g.roblox === x.universeId);
    // Drop the "[NEW UPDATE]" tags and emoji that names carry.
    const name = String(x.name || '').replace(/\[[^\]]*\]|[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    return known ? { id: known.id, name: known.name, roblox: x.universeId } : { id: 'rbx-' + x.universeId, name: name + ' (Roblox)', roblox: x.universeId };
  });
  if (!games.length) throw new Error('empty top list');
  return { month: new Date(now).toISOString().slice(0, 7), games };
}
// What one turn of the timer fetches: a single game, ten App Store games or five Roblox games.
function gameUnits(top = []) {
  const units = GAME_SOURCES.filter(g => !g.apple && !g.roblox).map(g => [g]);
  for (const [list, size] of [[GAME_SOURCES.filter(g => g.apple), GAME_BATCH], [top, ROBLOX_BATCH]])
    for (let i = 0; i < list.length; i += size) units.push(list.slice(i, i + size));
  return units;
}
// Returns the cleaned text: cleaning a long article is the timer's biggest cost.
// Image tags in some feeds run to thousands of characters: plainNews is slow on them and leaves them in
// the text. So everything but line breaks and lists goes first, drawings with their contents.
const feedText = s => plainNews(s.slice(0, 60000).replace(/<svg\b[\s\S]{0,9000}?<\/svg>|<(?!\/?(?:p|h\d|br|ul|ol|li|div)\b)[^>]{0,9000}>|&nbsp;/gi, ' ').slice(0, GAME_TEXT * 2));
const longer = (a, b) => { const y = feedText(b); if (a.length <= y.length) return y; const x = feedText(a); return y.length > x.length ? y : x; };
async function sourceItems(g, now, kept) {
  if (g.riot) {
    const html = await sourceText(g.riot + '/en-us/news/tags/patch-notes/');
    const data = JSON.parse(html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)[1]);
    const cards = data.props.pageProps.page.blades.find(b => b.type === 'articleCardGrid').items;
    return cards.slice(0, GAME_ITEMS).map(c => {
      const link = String((c.action && c.action.payload && c.action.payload.url) || '');
      return { title: c.title, url: link.startsWith('/') ? g.riot + link : link, time: Date.parse(c.publishedAt),
        text: c.description && c.description.body, image: c.media && c.media.url };
    });
  }
  if (g.fortnite) {
    const d = (await sourceJson('https://fortnite-api.com/v2/news/br?language=en')).data;
    return d.motds.slice(0, GAME_ITEMS).map(m => ({ title: m.title, url: 'https://www.fortnite.com/news', time: Date.parse(d.date), text: m.body, image: m.tileImage }));
  }
  if (g.wiki) {
    // action=raw is the form of the page the wiki's robots file allows; its api.php is not.
    const page = 'https://www.mariowiki.com/' + g.wiki;
    const raw = await sourceText('https://www.mariowiki.com/index.php?title=' + g.wiki + '&action=raw');
    return wikiVersions(raw).map(n => ({ ...n, url: page }));
  }
  const xml = await sourceText(g.feed);
  return xml.split(/<item[\s>]/).slice(1, GAME_ITEMS + 1).map(part => {
    const tag = n => xmlText((part.match(new RegExp('<' + n + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + n + '>')) || [])[1]).trim();
    const title = tag('title'), url = tag('link'), size = part.length;
    const same = Object.values(kept || {}).find(k => k && k.size === size && k.url === url && k.title === title.slice(0, 160));
    if (same) return { ...same, plain: true }; // cleaned on an earlier turn and not edited since
    const pictures = [...new Set([...part.matchAll(/<media:(?:content|thumbnail)[^>]*?\surl="([^"]+)"|<img[^>]*?\ssrc="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/g)]
      .map(m => xmlText(m[1] || m[2])))];
    return { title, url, size, time: Date.parse(tag('pubDate')), plain: true, text: longer(xmlText(tag('description')), tag('content:encoded')), // some feeds escape their text twice
      image: pictures[0], images: pictures.slice(1) };
  });
}
// Descriptions, pictures and release dates come from IGDB (free for non-commercial use,
// signed in through Twitch). One request a turn asks for every game by its exact name;
// a name IGDB spells differently gets no details unless its `igdb` field gives that spelling.
const IGDB_SKIP = ['playstation', 'xbox', 'roblox']; // services, not games
let _igdbToken = { value: '', until: 0 };
async function igdbToken(env) {
  if (Date.now() < _igdbToken.until) return _igdbToken.value;
  const r = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ client_id: env.IGDB_CLIENT_ID, client_secret: env.IGDB_CLIENT_SECRET, grant_type: 'client_credentials' }) });
  if (!r.ok) throw new Error('Twitch ' + r.status);
  const d = await r.json();
  _igdbToken = { value: d.access_token, until: Date.now() + Math.max(0, d.expires_in - 3600) * 1000 };
  return d.access_token;
}
const igdbPicture = (image, size) => (image && /^\w+$/.test(image.image_id) ? 'https://images.igdb.com/igdb/image/upload/' + size + '/' + image.image_id + '.jpg' : '');
async function igdbAsk(env, fields, games) {
  const r = await fetch('https://api.igdb.com/v4/games', { method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'Client-ID': env.IGDB_CLIENT_ID, Authorization: 'Bearer ' + await igdbToken(env), Accept: 'application/json' },
    body: 'fields ' + fields + '; where name = (' + games.map(g => JSON.stringify(g.igdb || g.name)).join(',') + '); limit 500;' });
  if (!r.ok) throw new Error('IGDB ' + r.status);
  return r.json();
}
// Several entries can share a name: the most rated one is the one people mean.
const igdbMatch = (found, game) => found.filter(x => x.name === (game.igdb || game.name)).sort((a, b) => (b.total_rating_count || 0) - (a.total_rating_count || 0))[0];
// Every cover in one request, kept for a day.
let _igdbCovers = { until: 0, icons: {} };
async function igdbCovers(env) {
  if (Date.now() < _igdbCovers.until) return _igdbCovers.icons;
  const games = GAME_SOURCES.filter(g => !g.roblox && !IGDB_SKIP.includes(g.id));
  const found = await igdbAsk(env, 'name,total_rating_count,cover.image_id', games), icons = {};
  for (const game of games) {
    const url = igdbPicture((igdbMatch(found, game) || {}).cover, 't_thumb');
    if (url) icons[game.id] = url;
  }
  _igdbCovers = { until: Date.now() + 24 * HOUR_MS, icons };
  return icons;
}
// Half the games a turn: all of them at once went over the free plan's processor time.
async function igdbInfo(env, half) {
  const games = GAME_SOURCES.filter(g => !g.roblox && !IGDB_SKIP.includes(g.id)).filter((g, i) => i % 2 === half);
  const found = await igdbAsk(env, 'name,summary,url,first_release_date,total_rating,total_rating_count,genres.name,platforms.abbreviation,cover.image_id,screenshots.image_id', games), info = {};
  for (const game of games) {
    const d = igdbMatch(found, game);
    if (!d || !d.summary) continue;
    const pictures = (d.screenshots || []).map(x => igdbPicture(x, 't_screenshot_big')).concat(igdbPicture(d.cover, 't_cover_big')).filter(Boolean);
    info[game.id] = { about: true, info: true, title: d.name.slice(0, 160), url: httpsUrl(d.url), time: 0,
      released: (Number(d.first_release_date) || 0) * 1000, text: plainNews(d.summary), image: pictures[0] || '', images: pictures.slice(1, GAME_SHOTS),
      facts: gameFacts([d.total_rating && 'IGDB ' + Math.round(d.total_rating) + '/100', d.genres && d.genres[0] && d.genres[0].name,
        (d.platforms || []).map(p => p.abbreviation).filter(Boolean).slice(0, 4).join(', ')]).slice(0, 160) };
  }
  return info;
}
async function refreshGameNews(env, now) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  let top = await readJson(env, accessToken, 'game_news/_top').catch(() => null);
  if (!top || top.month !== new Date(now).toISOString().slice(0, 7)) {
    try {
      top = await robloxTop(now);
      await putJson(env, accessToken, 'game_news/_top', top);
    } catch (e) { console.warn('roblox top', e.message); } // last month's list stays
  }
  const units = gameUnits((top && top.games) || []);
  if (env.IGDB_CLIENT_ID && env.IGDB_CLIENT_SECRET) units.push([{ id: 'igdb', half: 0 }], [{ id: 'igdb', half: 1 }]);
  const unit = units[Math.floor(now / (60 * 1000)) % units.length], g = unit[0];
  try {
    if (g.id === 'igdb') {
      const info = await igdbInfo(env, g.half);
      // An empty answer keeps what was saved before.
      if (Object.keys(info).length) await patchJson(env, accessToken, 'game_news/_info', info);
      return;
    }
    const found = g.apple ? await appleItems(unit) : g.roblox ? await robloxItems(unit) : [[g, await sourceItems(g, now, g.feed ? ((await readJson(env, accessToken, `game_news/${g.id}`).catch(() => null)) || {}).items : [])]];
    const saved = {};
    for (const [game, list] of found) {
      const items = list.map((n, at) => ({ title: String(n.title || '').slice(0, 160), url: httpsUrl(n.url),
        time: Number(n.time) || now, text: n.plain ? n.text : plainNews(n.text), image: httpsUrl(n.image || (at === 0 ? game.picture : '')),
        ...(n.images ? { images: n.images.map(httpsUrl).filter(Boolean).slice(0, GAME_SHOTS) } : {}),
        ...(n.facts ? { facts: String(n.facts).slice(0, 160) } : {}),
        ...(n.about ? { about: true } : {}), ...(n.size ? { size: n.size } : {}),
        ...(n.credit ? { credit: n.credit } : {}) })).filter(n => n.title && n.url);
      if (items.length) saved[game.id] = { at: now, items };
    }
    // PATCH replaces only the games named, so one that failed keeps its older news.
    if (Object.keys(saved).length) await patchJson(env, accessToken, 'game_news', saved);
  } catch (e) { console.warn('game news', unit.map(x => x.id).join(','), e.message); }
}
// The list changes monthly, so an hour's memory is plenty.
let _topCache = { at: 0, month: '', games: [] };
async function savedTop(env) {
  if (Date.now() - _topCache.at < HOUR_MS && _topCache.games.length) return _topCache;
  try {
    const d = await readJson(env, await getAccessToken(env.SERVICE_ACCOUNT_JSON), 'game_news/_top');
    if (d && d.games) _topCache = { at: Date.now(), month: d.month, games: d.games.map(g => ({ id: g.id, name: g.name })) };
  } catch (e) { console.warn('roblox top', e.message); }
  return _topCache;
}
let _infoCache = { at: 0, games: {} };
async function savedInfo(env, token) {
  if (Date.now() - _infoCache.at < HOUR_MS) return _infoCache.games;
  try {
    const d = await readJson(env, await token, 'game_news/_info');
    if (d) _infoCache = { at: Date.now(), games: d };
  } catch (e) { console.warn('game info', e.message); }
  return _infoCache.games;
}
async function handleGameTop(req, env, corsHeaders) {
  if (!await takeSlot(env, 'games_ip', clientIp(req), 240, HOUR_MS)) return jsonResp({ error: 'Too many requests. Try again later.' }, 429, corsHeaders);
  const { month, games } = await savedTop(env);
  return jsonResp({ month, games }, 200, corsHeaders);
}
// Small square pictures shown beside a game's name. Steam games need none from here:
// the browser builds their address from the number. A source that fails leaves its games out,
// and a game no store has a picture for gets the square crop of its IGDB cover.
const ICON_APPS = { fortnite: 1261357853, 'wild-rift': 1480616990, 'teamfight-tactics': 1480616748, playstation: 410896080, xbox: 736179781 };
async function handleGameIcons(req, env, corsHeaders) {
  if (!await takeSlot(env, 'games_ip', clientIp(req), 240, HOUR_MS)) return jsonResp({ error: 'Too many requests. Try again later.' }, 429, corsHeaders);
  const ids = [...new Set((new URL(req.url).searchParams.get('ids') || '').split(','))].filter(x => /^[a-z0-9-]{2,40}$/.test(x)).slice(0, 30);
  const icons = {}, apple = [], roblox = [];
  for (const id of ids) {
    const g = GAME_SOURCES.find(s => s.id === id);
    const universe = g ? g.roblox : (id.match(/^rbx-(\d{1,15})$/) || [])[1];
    const app = (g && g.apple) || ICON_APPS[id];
    if (universe) roblox.push([id, Number(universe)]);
    else if (app) apple.push([id, app]);
    else if (g && g.picture) icons[id] = g.picture;
  }
  const asks = [];
  for (let i = 0; i < apple.length; i += 10) {
    const part = apple.slice(i, i + 10);
    asks.push(cachedJson(ALLOWED_ORIGIN + '/api/appstore?ids=' + part.map(x => x[1]).join(','), 86400).then(d => {
      for (const [id, app] of part) {
        const a = (d.results || []).find(r => r.trackId === app);
        const url = httpsUrl(a && (a.artworkUrl100 || a.artworkUrl512));
        if (url) icons[id] = url;
      }
    }));
  }
  if (roblox.length) {
    asks.push(cachedJson('https://thumbnails.roblox.com/v1/games/icons?size=150x150&format=Png&universeIds=' + roblox.map(x => x[1]).join(','), 86400).then(d => {
      for (const [id, universe] of roblox) {
        const url = httpsUrl(((d.data || []).find(t => t.targetId === universe) || {}).imageUrl);
        if (url) icons[id] = url;
      }
    }));
  }
  await Promise.allSettled(asks);
  const bare = GAME_SOURCES.filter(g => ids.includes(g.id) && !icons[g.id] && !g.roblox && !IGDB_SKIP.includes(g.id));
  if (bare.length && env.IGDB_CLIENT_ID && env.IGDB_CLIENT_SECRET) {
    try {
      const covers = await igdbCovers(env);
      for (const g of bare) if (covers[g.id]) icons[g.id] = covers[g.id];
    } catch (e) { console.warn('game icons', e.message); }
  }
  return jsonResp({ icons }, 200, corsHeaders);
}
async function handleGameSearch(req, env, corsHeaders) {
  if (!await takeSlot(env, 'games_ip', clientIp(req), 240, HOUR_MS)) return jsonResp({ error: 'Too many requests. Try again later.' }, 429, corsHeaders);
  const q = (new URL(req.url).searchParams.get('q') || '').trim().toLowerCase().slice(0, 60);
  if (q.length < 2) return jsonResp({ games: [] }, 200, corsHeaders);
  const own = GAME_SOURCES.filter(g => !g.roblox).concat((await savedTop(env)).games).filter(g => g.name.toLowerCase().includes(q)).slice(0, 8).map(g => ({ id: g.id, name: g.name }));
  try {
    const d = await cachedJson('https://store.steampowered.com/api/storesearch/?cc=us&l=en&term=' + encodeURIComponent(q), 86400);
    const games = (d.items || []).filter(i => i && i.type === 'app' && Number.isInteger(i.id)).slice(0, 8)
      .map(i => ({ id: i.id, name: String(i.name || '').slice(0, 100) }));
    return jsonResp({ games: own.concat(games) }, 200, corsHeaders);
  } catch (e) { return own.length ? jsonResp({ games: own }, 200, corsHeaders) : jsonResp({ error: 'Could not reach Steam' }, 502, corsHeaders); }
}
// Plain text that keeps its lines: paragraphs, headings and list points stay apart.
function plainNews(s) {
  return String(s || '').replace(/\[img[^\]]*\][^\[]*\[\/img\]|\[previewyoutube[^\]]*\]\[\/previewyoutube\]/gi, ' ')
    .replace(/\{STEAM_[A-Z_]+\}\S*/g, ' ').replace(/\[\*\]|<li[^>]{0,200}>/gi, '\n• ')
    .replace(/\[\/?(?:p|h\d|list|olist|br)[^\]]{0,40}\]|<\/?(?:p|h\d|br|ul|ol|div)\b[^>]{0,200}>/gi, '\n')
    .replace(/\[\/?[a-z*][^\]]{0,200}\]/gi, ' ').replace(/<[^>]{0,200}>/g, ' ').replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\S\n]{2,}|[^\S \n]/g, ' ').replace(/ ?\n[\n ]*/g, '\n').replace(/• *\n/g, '• ').trim().slice(0, GAME_TEXT);
}
async function handleGameNews(req, env, corsHeaders) {
  if (!await takeSlot(env, 'games_ip', clientIp(req), 240, HOUR_MS)) return jsonResp({ error: 'Too many requests. Try again later.' }, 429, corsHeaders);
  const apps = [...new Set((new URL(req.url).searchParams.get('apps') || '').split(',').filter(a => /^([1-9]\d{0,9}|rbx-[1-9]\d{0,15})$/.test(a) || GAME_SOURCES.some(g => g.id === a)))].slice(0, 10);
  let token = null;
  const checked = {}; // when each source last answered
  const lists = await Promise.all(apps.map(async app => {
    try {
      if (!/^\d+$/.test(app)) {
        const saved = await readJson(env, await (token = token || getAccessToken(env.SERVICE_ACCOUNT_JSON)), 'game_news/' + app);
        const info = (await savedInfo(env, token))[app];
        if (saved && saved.at) checked[app] = saved.at;
        return Object.values((saved && saved.items) || {}).concat(info || []).map(n => ({ ...n, app }));
      }
      // Only the developer's own announcements, not press articles.
      const d = await cachedJson(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${app}&count=5&maxlength=0&feeds=steam_community_announcements`, 3600);
      // A missing player count only drops that line.
      const now = await cachedJson(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${app}`, 3600).catch(() => null);
      const playing = now && now.response && now.response.player_count;
      return ((d.appnews && d.appnews.newsitems) || []).map(n => {
        const body = String(n.contents || '').replace(/\{STEAM_CLAN(?:_LOC)?_IMAGE\}/g, 'https://clan.akamai.steamstatic.com/images');
        const shots = [...new Set(body.match(/https:\/\/[^\s"'\[\]<>]+?\.(?:png|jpe?g|gif|webp)/g) || [])].slice(0, GAME_SHOTS);
        return { app: Number(app), title: String(n.title || '').slice(0, 160), url: String(n.url || ''), time: Number(n.date) * 1000,
          text: plainNews(body), image: shots[0] || '', images: shots.slice(1), ...(playing ? { facts: bigNumber(playing) + ' playing on Steam' } : {}) };
      }).filter(n => /^https:\/\//.test(n.url) && n.time > 0);
    } catch (e) { return null; }
  }));
  if (apps.length && lists.every(l => l === null)) return jsonResp({ error: 'Could not reach Steam' }, 502, corsHeaders);
  return jsonResp({ checked, items: lists.filter(Boolean).flat().sort((a, b) => b.time - a.time) }, 200, corsHeaders);
}

// Klipy's Tenor-style API, answered in the shape the app already reads.
// Nothing about the person searching is passed on.
async function klipyGifs(key, endpoint, q, limit, corsHeaders) {
  const url = new URL('https://api.klipy.com/v2/' + (endpoint === 'search' && q ? 'search' : 'featured'));
  url.searchParams.set('key', key);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('contentfilter', 'high');
  url.searchParams.set('media_filter', 'gif,tinygif');
  if (endpoint === 'search' && q) url.searchParams.set('q', q);
  let r;
  try { r = await fetch(url.toString()); } catch (e) {
    return jsonResp({ error: 'Could not reach Klipy' }, 502, corsHeaders);
  }
  const body = await r.json().catch(() => null);
  if (!r.ok || !body || !Array.isArray(body.results)) return jsonResp({ error: 'Klipy error' }, 502, corsHeaders);
  const data = body.results.map(item => {
    const f = (item && item.media_formats) || {};
    const small = f.tinygif || f.gif, full = f.gif || f.tinygif;
    return small && small.url ? { images: { fixed_height_small: { url: small.url }, original: { url: full.url } } } : null;
  }).filter(Boolean);
  return jsonResp({ provider: 'klipy', data }, 200, corsHeaders);
}

async function handleCspReport(req, env, corsHeaders) {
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
    } catch (e) { }
  }
  return new Response(null, { status: 204, headers: corsHeaders });
}

async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  const xa = new Uint8Array(x), ya = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < xa.length; i++) d |= xa[i] ^ ya[i];
  return d === 0;
}

async function handleDeploy(req, env, corsHeaders) {
  const key = req.headers.get('X-Deploy-Key');
  const expected = env.DEPLOY_KEY || env.Claude_RemoteAccessKey; // second name: the secret not yet renamed
  if (!key || !expected || !(await safeEqual(key, expected))) {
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

  // A signed-in person is counted by account. Everyone else shares a small daily allowance, so a
  // stranger can't use up the emails that accounts need. Older app versions still come this way.
  let by = null;
  if (body.idToken) { try { by = (await verifyFirebaseIdToken(body.idToken, env)).number; } catch (e) { return jsonResp({ error: 'Sign in again' }, 401, corsHeaders); } }
  const room = by ? await takeSlot(env, 'otp_send_acct', by, 6, HOUR_MS) && await takeSlot(env, 'otp_day', 'accounts', Number(env.OTP_PER_DAY) || 100, 24 * HOUR_MS)
    : await takeSlot(env, 'otp_send_ip', clientIp(req), 10, HOUR_MS) && await takeSlot(env, 'otp_day', 'strangers', Number(env.OTP_STRANGERS_PER_DAY) || 30, 24 * HOUR_MS);
  if (!room ||
      !await takeSlot(env, 'otp_send_email', email, 3, 15 * 60 * 1000)) {
    return jsonResp({ error: 'Too many codes requested. Try again later.' }, 429, corsHeaders);
  }

  const sent = await mailCode(env, email);
  if (sent.error) return jsonResp({ error: 'Could not send the verification email: ' + sent.error }, 502, corsHeaders);
  return jsonResp({ challenge: sent.challenge }, 200, corsHeaders);
}
// Emails a code. With `use`, the code is good for that one thing and nothing else.
async function mailCode(env, email, use) {
  const codeBytes = new Uint32Array(1);
  crypto.getRandomValues(codeBytes);
  const secureCode = String(100000 + (codeBytes[0] % 900000));
  const exp = Date.now() + OTP_TTL_MS;
  const codeMac = await otpCodeMac(env, email, exp, secureCode);
  const challenge = await signOtpChallenge(env, { email, codeMac, exp, ...(use ? { use } : {}) });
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
  if (!sendRes.ok) return { error: (await sendRes.text().catch(() => '')) || String(sendRes.status) };
  return { challenge };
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
    return jsonResp({ error: 'That code has expired, request a new one' }, 401, corsHeaders);
  }
  if (payload.use || Date.now() > payload.exp) {
    return jsonResp({ error: 'That code has expired, request a new one' }, 401, corsHeaders);
  }
  if (!await takeSlot(env, 'otp_verify', String(payload.codeMac), 5, OTP_TTL_MS)) {
    return jsonResp({ error: 'Too many attempts: request a new code' }, 429, corsHeaders);
  }
  const codeMac = await otpCodeMac(env, payload.email, payload.exp, code);
  if (codeMac !== payload.codeMac) {
    return jsonResp({ error: 'Incorrect code' }, 401, corsHeaders);
  }
  return jsonResp({ ok: true, email: payload.email }, 200, corsHeaders);
}

// The email a valid emailed code proves, or null.
async function otpEmail(env, body, use) {
  const challenge = typeof body.otpChallenge === 'string' ? body.otpChallenge : '';
  const code = typeof body.otpCode === 'string' ? body.otpCode.trim() : '';
  if (!challenge || !/^\d{6}$/.test(code)) return null;
  let payload; try { payload = await verifyOtpChallenge(env, challenge); } catch (e) { return null; }
  if (Date.now() > payload.exp || (payload.use || '') !== (use || '')) return null;
  if (!await takeSlot(env, 'otp_verify', String(payload.codeMac), 5, OTP_TTL_MS)) return null;
  if ((await otpCodeMac(env, payload.email, payload.exp, code)) !== payload.codeMac) return null;
  // A code with a use works once.
  return !use || await takeSlot(env, 'otp_used', String(payload.codeMac), 1, OTP_TTL_MS) ? cleanEmail(payload.email) : null;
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
function netOf(ip) {
  if (!ip || ip.indexOf(':') === -1 || ip.indexOf('.') !== -1) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const full = tail === undefined ? h : h.concat(Array(Math.max(0, 8 - h.length - t.length)).fill('0'), t);
  return full.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
function clientIp(req) {
  return netOf(req.headers.get('CF-Connecting-IP') || 'unknown');
}
async function takeSlot(env, bucket, id, max, windowMs) {
  try {
    const token = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
    const key = await hmacHex(env, 'scb-rate-v1', id);
    const url = `${dbBaseUrl(env)}/rate_limits/${bucket}/${key}.json?access_token=${token}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const read = await fetch(url, { headers: { 'X-Firebase-ETag': 'true' } });
      if (!read.ok) throw new Error('read ' + read.status);
      const etag = read.headers.get('ETag');
      const slot = await read.json();
      if (!etag) throw new Error('no ETag');
      const now = Date.now();
      const current = slot && now - slot.start < windowMs ? slot : { start: now, count: 0 };
      if (current.count >= max) return false;
      const write = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'if-match': etag },
        body: JSON.stringify({ start: current.start, count: current.count + 1 })
      });
      if (write.ok) return true;
      if (write.status !== 412) throw new Error('write ' + write.status);
    }
  } catch (e) {
    // Still refused, but not as "too many tries": that would blame the person for our fault.
    console.error('Rate limit check failed:', e.message);
    throw busy('limit not checked');
  }
  return false;
}

async function verifyPasswordHash(password, stored) {
  if (typeof stored !== 'string') return false;
  stored = stored.trim();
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
  if (clientData.origin !== ALLOWED_ORIGIN) return false;
  if (clientData.challenge !== challengePayload.challengeB64u) return false;
  if (!await isUserVerifiedForThisSite(authDataBuf)) return false;
  const pubKey = await crypto.subtle.importKey('spki', spkiBuf, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const clientDataHash = await crypto.subtle.digest('SHA-256', clientDataBuf);
  const signedData = new Uint8Array(authDataBuf.byteLength + clientDataHash.byteLength);
  signedData.set(new Uint8Array(authDataBuf), 0);
  signedData.set(new Uint8Array(clientDataHash), authDataBuf.byteLength);
  const rawSig = derToRawEcdsaSig(sigBuf);
  if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, rawSig, signedData.buffer)) return false;
  return takeSlot(env, 'passkey_used', challengePayload.challengeB64u, 1, PASSKEY_CHALLENGE_TTL_MS);
}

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

let cachedToken = null;
async function getAccessToken(serviceAccountJson) {
  if (cachedToken && cachedToken.key === serviceAccountJson && Date.now() < cachedToken.until) return cachedToken.token;
  const sa = parseServiceAccount(serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/identitytoolkit',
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

const OWNER_NUMBER = '2015';
const INCIDENT_WINDOW_MS = 10 * 60 * 1000;
const INCIDENT_ALERT_THRESHOLD = 5;
const INCIDENTS_PER_HOUR = 20;
const _hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
async function _sha256Bytes(data) { return new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data)); }
async function _hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? new TextEncoder().encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data)));
}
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
function vaultStore(env) {
  // Nothing leaves Cloudflare unencrypted: without the key there is no off-site copy.
  if (env.B2_KEY_ID && env.B2_APP_KEY && env.B2_BUCKET && env.B2_ENDPOINT && env.VAULT_ENC_KEY) {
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
async function patchJson(env, accessToken, path, value) {
  const r = await fetch(`${dbBaseUrl(env)}/${path}.json?access_token=${accessToken}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  if (!r.ok) throw new Error('write failed: ' + path);
}
// Developer keys: a 10 digit code an admin is shown once and types before anything destructive.
// Only a keyed hash is stored, in a node no browser can read. Ten wrong tries an hour, then wait.
const DEVKEY_TRIES = 10;
const DEVKEY_WINDOW_MS = 5 * 60 * 1000, DEVKEY_FRESH_S = 10 * 60;
// A right code opens a short window for the sign-in session that typed it, and no other.
// Releasing a lockdown needs that window.
async function devUnlocked(env, accessToken, claims) {
  const u = await readJson(env, accessToken, `dev_unlock/${claims.number}`);
  return !!u && u.until > Date.now() && u.at === (claims.auth_time || 0);
}
async function devKeyHash(env, salt, code) { return _hex(await _hmac(env.SERVICE_ACCOUNT_JSON, salt + ':' + code)); }
function newDevKey() {
  let out = '';
  while (out.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 250 && out.length < 10) out += b % 10;
  return out;
}
async function mayHaveDevKey(env, accessToken, number) {
  if (number === OWNER_NUMBER) return true;
  const a = await readJson(env, accessToken, `users/${number}/adminAccess`);
  if (!a || (a.expiresAt && Date.now() >= a.expiresAt)) return false;
  return Object.values(a.permissions || {}).includes('dev_key');
}
// null when the code is right, otherwise { error, status, ... } to send back.
async function checkDevKey(env, accessToken, number, code) {
  const rec = await readJson(env, accessToken, `dev_keys/${number}`);
  if (!rec) return { status: 403, error: 'Create your developer key first', noKey: true };
  const slot = `dev_key_tries/${number}/${Math.floor(Date.now() / 3600000)}`;
  const count = async by => {
    const r = await fetch(`${dbBaseUrl(env)}/${slot}.json?access_token=${accessToken}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ '.sv': { increment: by } }) });
    if (!r.ok) throw new Error('could not count the try');
    return r.json();
  };
  const tries = await count(1);
  if (typeof tries !== 'number' || tries > DEVKEY_TRIES) return { status: 429, error: 'Too many wrong codes. Try again in an hour.' };
  if (typeof code !== 'string' || !(await safeEqual(await devKeyHash(env, rec.salt, code), rec.hash))) return { status: 403, error: 'Wrong developer key', wrong: true };
  await count(-1);
  return null;
}
async function handleDevKey(req, env, corsHeaders) {
  let body, claims;
  try { body = await req.json(); claims = await verifyFirebaseIdToken(body && body.idToken, env); } catch (e) { return jsonResp({ error: 'Sign in again' }, 401, corsHeaders); }
  const number = claims.number, accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const no = p => jsonResp({ ...p, status: undefined }, p.status, corsHeaders);
  try {
    if (await sessionEnded(env, accessToken, claims)) return jsonResp({ error: 'Sign in again' }, 401, corsHeaders);
    if (!(await mayHaveDevKey(env, accessToken, number))) return jsonResp({ error: 'You do not have the developer key permission' }, 403, corsHeaders);
    const audit = async (action, target) => {
      const now = Date.now();
      try { await putJson(env, accessToken, `admin_site/audit_log/w${now}_${Math.random().toString(36).slice(2, 8)}`, { at: now, by: Number(number), action, ...(target ? { target } : {}) }); }
      catch (e) { console.warn('audit entry not saved', e.message); }
    };
    const rec = await readJson(env, accessToken, `dev_keys/${number}`);
    if (body.action === 'status') return jsonResp({ ok: true, has: !!rec, at: rec ? rec.at : null }, 200, corsHeaders);
    if (body.action === 'lock') { await putJson(env, accessToken, `dev_unlock/${number}`, null); return jsonResp({ ok: true }, 200, corsHeaders); }
    if (body.action === 'create') {
      if (!(Date.now() / 1000 - claims.auth_time < DEVKEY_FRESH_S)) return jsonResp({ error: 'Sign out and back in, then make the key within 10 minutes' }, 403, corsHeaders);
      if (rec) { const bad = await checkDevKey(env, accessToken, number, body.code); if (bad) return no(bad); }
      const code = newDevKey(), salt = _hex(crypto.getRandomValues(new Uint8Array(16)));
      await putJson(env, accessToken, `dev_keys/${number}`, { salt, hash: await devKeyHash(env, salt, code), at: Date.now() });
      await audit('created a developer key');
      return jsonResp({ ok: true, code }, 200, corsHeaders);
    }
    const bad = await checkDevKey(env, accessToken, number, body.code); if (bad) return no(bad);
    if (body.action === 'verify') {
      await putJson(env, accessToken, `dev_unlock/${number}`, { until: Date.now() + DEVKEY_WINDOW_MS, at: claims.auth_time || 0 });
      return jsonResp({ ok: true }, 200, corsHeaders);
    }
    if (body.action === 'reset') {
      const n = Number(body.number);
      if (number !== OWNER_NUMBER || !Number.isInteger(n) || n < 1 || String(n) === OWNER_NUMBER) return jsonResp({ error: 'Only the owner can reset another admin\'s key' }, 403, corsHeaders);
      await putJson(env, accessToken, `dev_keys/${n}`, null);
      await putJson(env, accessToken, `dev_unlock/${n}`, null);
      await audit('reset a developer key', n);
      return jsonResp({ ok: true }, 200, corsHeaders);
    }
    return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  } catch (e) { return jsonResp({ error: e.message }, 502, corsHeaders); }
}

// Admin → Owner Tools → Firebase Rules Manager. A browser can't read or publish database
// rules; the service account can. Owner only. What is live is saved before every publish.
// Publishing also needs the owner's developer key.
const RULES_MAX = 900000;
function parseRules(text) {
  const bare = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || '');
  return JSON.parse(bare);
}
async function handleAdminRules(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  const url = `${dbBaseUrl(env)}/.settings/rules.json?access_token=${accessToken}`;
  const live = async () => { const r = await fetch(url); if (!r.ok) throw new Error('could not read the live rules'); return r.text(); };
  try {
    if (c.body.action === 'get') return jsonResp({ ok: true, rules: await live() }, 200, corsHeaders);
    if (c.body.action === 'previous') {
      const b = await readJson(env, accessToken, 'rules_backups/latest');
      return b && b.rules ? jsonResp({ ok: true, rules: b.rules, at: b.at }, 200, corsHeaders) : jsonResp({ error: 'Nothing saved yet' }, 404, corsHeaders);
    }
    if (c.body.action !== 'publish') return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
    const bad = await checkDevKey(env, accessToken, c.claims.number, c.body.devKey);
    if (bad) return jsonResp({ error: bad.error, noKey: bad.noKey, wrong: bad.wrong }, bad.status, corsHeaders);
    const text = c.body.rules;
    if (typeof text !== 'string' || !text || text.length > RULES_MAX) return jsonResp({ error: 'Rules are missing or too large' }, 400, corsHeaders);
    let parsed; try { parsed = parseRules(text); } catch (e) { return jsonResp({ error: 'Not valid JSON: ' + e.message }, 400, corsHeaders); }
    const root = parsed && parsed.rules;
    if (!root || typeof root !== 'object') return jsonResp({ error: 'There is no "rules" section' }, 400, corsHeaders);
    if ([root['.read'], root['.write']].some(v => v === true || v === 'true')) return jsonResp({ error: 'Refused: these rules open the whole database to everyone' }, 400, corsHeaders);
    const now = Date.now(), before = { at: now, by: Number(c.claims.number), rules: await live() };
    await putJson(env, accessToken, `rules_backups/${now}`, before);
    await putJson(env, accessToken, 'rules_backups/latest', before);
    const r = await fetch(url, { method: 'PUT', body: text });
    if (!r.ok) { const d = await r.json().catch(() => null); return jsonResp({ error: 'Firebase refused them: ' + ((d && d.error) || r.status) }, 400, corsHeaders); }
    try { await putJson(env, accessToken, `admin_site/audit_log/w${now}_${Math.random().toString(36).slice(2, 8)}`, { at: now, by: before.by, action: 'published database rules' }); }
    catch (e) { console.warn('rules published, audit entry not saved', e.message); }
    return jsonResp({ ok: true }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: e.message }, 502, corsHeaders); }
}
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
      if (data === null || typeof data !== 'object') {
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
async function handleLockdown(req, env, corsHeaders, action) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  const now = Date.now();
  try {
    if (action === 'release') {
      if (!(await devUnlocked(env, accessToken, c.claims))) return jsonResp({ error: 'Developer key needed' }, 403, corsHeaders);
      await putJson(env, accessToken, 'lockdown', { active: false, at: now, releasedAt: now });
      await putJson(env, accessToken, 'security_alert', null);
      return jsonResp({ ok: true, active: false }, 200, corsHeaders);
    }
    let id, cursor = null;
    if (action === 'start' && !(await devUnlocked(env, accessToken, c.claims))) return jsonResp({ error: 'Developer key needed' }, 403, corsHeaders);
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

const NUMBER_CHECKS_PER_HOUR = 120;
async function handleRecoveryQuestions(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const n = body && body.number;
  if (!Number.isInteger(n) || n < 1000 || n > 99999) return jsonResp({ error: 'Bad request' }, 400, corsHeaders);
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (!(await allowPerHour(env, accessToken, 'recovery_questions', callerIp(req), 30))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  const user = await readJson(env, accessToken, `users/${n}`);
  await addPrivateSecQuestions(user, n, env, accessToken);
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
    const found = new Set(users.filter(u => String(u.email || '').trim().toLowerCase() === email).map(u => String(u.number)));
    const privs = (await readJson(env, accessToken, 'users_private')) || {};
    for (const k of Object.keys(privs)) if (ACCOUNT_KEY.test(k) && privs[k] && String(privs[k].email || '').trim().toLowerCase() === email) found.add(k);
    if (found.size > 1) { // the one who proved it wins over whoever only typed it in
      const proofs = (await readJson(env, accessToken, 'account_proofs')) || {};
      for (const k of [...found]) if (!proofs[k] || cleanEmail(proofs[k].email) !== email) found.delete(k);
    }
    return jsonResp({ ok: true, number: found.size === 1 ? Number([...found][0]) : null }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
}
// Which account a verified Google sign-in belongs to, so the app can sign in before reading accounts.
async function handleGoogleLookup(req, env, corsHeaders) {
  let body; try { body = await req.json(); } catch (e) { return jsonResp({ error: 'Expected JSON body' }, 400, corsHeaders); }
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  if (!(await allowPerHour(env, accessToken, 'google_lookup', callerIp(req), LOGIN_LOOKUPS_PER_HOUR))) return jsonResp({ error: 'Too many requests' }, 429, corsHeaders);
  let claims;
  try { claims = await verifyGoogleIdToken(String((body && body.credential) || '')); }
  catch (e) { return jsonResp({ error: 'Invalid credentials' }, 401, corsHeaders); }
  try {
    const users = usersFromRaw(await readJson(env, accessToken, 'users'));
    const number = await googleLinkOf(env, accessToken, claims.sub, users);
    if (number === 'many') return jsonResp({ error: 'This Google account is linked to more than one account. Sign in with your number and password.' }, 409, corsHeaders);
    return jsonResp({ ok: true, number }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not check' }, 502, corsHeaders); }
}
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
    if (mode !== 'dry' && !(await devUnlocked(env, accessToken, c.claims))) return jsonResp({ error: 'Developer key needed' }, 403, corsHeaders);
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
          if (!hasVal(u[f]) || hasVal(pr[f])) continue;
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
          if (String(pr[f]) !== String(u[f])) { failed++; continue; }
          try { await putJson(env, accessToken, `users/${n}/${f}`, null); changed++; } catch (e) { failed++; }
        }
      }
      await putJson(env, accessToken, 'migration/email_dob', { at: now, stripped: changed, failed });
      return jsonResp({ ok: failed === 0, mode, changed, failed }, 200, corsHeaders);
    }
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
// Accounts whose owner asked for removal after months of no use. Run when the site owner
// opens the app. The server decides who is due, so the request can name nobody.
async function handleSelfDestruct(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  try {
    const users = usersFromRaw(await readJson(env, accessToken, 'users'));
    const now = Date.now();
    let destroyed = 0;
    for (const u of users) {
      const months = Number(u.selfDestructMonths) || 0;
      if (months <= 0 || u.deleted || String(u.number) === OWNER_NUMBER) continue;
      // The latest sign of life: one stale field must not remove an account that is in use.
      const last = Math.max(Number(u.lastActive) || 0, Number(u.lastSeen) || 0, Number(u.createdAt) || 0);
      if (!last || now - last < months * 30 * 86400000) continue;
      // Written first: afterwards this entry is the only record of who it was.
      const log = await fetch(`${dbBaseUrl(env)}/admin_site/self_destructed_log.json?access_token=${accessToken}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: u.number, name: String(u.name || '#' + u.number), lastSeen: last, selfDestructMonths: months, destroyedAt: now,
          devices: Object.values(u.devices || {}).map(d => d && d.label).filter(Boolean) })
      });
      if (!log.ok) throw new Error('write failed: log');
      const gone = { name: 'Deleted User', bio: '', customStatus: '', avatar: '', email: '', birthdate: '', googleEmail: '', linkedSyntaxAccountName: '',
        deleted: true, totpEnabled: false, faceMfaEnabled: false, selfDestructMonths: 0 };
      for (const f of ['pwd', 'totpSecret', 'faceDescriptor', 'googleSub', 'linkedSyntaxAccount', 'blocked', 'blockedCalls', 'blockedMessages',
        'devices', 'e2eEnc', 'e2eEncG', 'avatar3d', 'secQuestions', 'passkeys', 'trustedDevices', 'backupCodes', 'backupPinHash']) gone[f] = null;
      const up = {};
      for (const [f, v] of Object.entries(gone)) up[`users/${u.number}/${f}`] = v;
      up[`users_private/${u.number}`] = null;
      up[`push_subs/${u.number}`] = null;
      await patchRoot(env, accessToken, up);
      destroyed++;
    }
    return jsonResp({ ok: true, destroyed }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not complete' }, 502, corsHeaders); }
}

async function patchRoot(env, accessToken, updates) {
  const r = await fetch(`${dbBaseUrl(env)}/.json?access_token=${accessToken}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates) });
  if (!r.ok) throw new Error('write failed');
}
const isHash = (v) => typeof v === 'string' && v !== '';
// Recovery answers whose hashes are still on the shared account list.
const publicAnswers = u => Array.isArray(u.secQuestions) && u.secQuestions.some(q => q && q.hash);
function pwdScan(users, privs, marks) {
  const r = { accounts: users.length, withPublic: 0, withPrivate: 0, missing: 0, differing: 0, marked: 0, publicOnlyUnmarked: 0, answersPublic: users.filter(publicAnswers).length };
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
    if (mode !== 'dry' && !(await devUnlocked(env, accessToken, c.claims))) return jsonResp({ error: 'Developer key needed' }, 403, corsHeaders);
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
      for (const u of users) {
        if (isHash(u.pwd) && !isHash(privs[u.number] && privs[u.number].pwd)) up[`users_private/${u.number}/pwd`] = u.pwd;
        if (publicAnswers(u) && !(privs[u.number] && privs[u.number].secQuestions)) up[`users_private/${u.number}/secQuestions`] = u.secQuestions;
      }
      let changed = 0, failed = 0;
      if (Object.keys(up).length) { try { await patchRoot(env, accessToken, up); } catch (e) { failed = Object.keys(up).length; } }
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
        // Answers go only where the owner-only copy exists; the question names stay.
        if (publicAnswers(u) && privs[u.number] && privs[u.number].secQuestions) { up[`users/${u.number}/secQuestions`] = u.secQuestions.map(q => ({ q: String((q && q.q) || '') })); if (!isHash(u.pwd)) changed++; }
        if (!isHash(u.pwd)) continue;
        up[`migration/pwd_moved/${u.number}`] = true;
        up[`users/${u.number}/pwd`] = null;
        changed++;
      }
      let failed = 0;
      if (changed) { try { await patchRoot(env, accessToken, up); } catch (e) { failed = changed; changed = 0; } }
      await putJson(env, accessToken, 'migration/pwd', { at: now, stripped: changed, failed });
      return jsonResp({ ok: failed === 0, mode, changed, failed }, 200, corsHeaders);
    }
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
// Moves chat messages from the list on each chat to one record per message (chat_messages/<chat>/<id>).
// A few chats per call, so each call stays inside the free plan's limits: the caller passes `next` back
// as `after` until `done`. migration/messages/<chat> remembers which messages were already taken, so
// copying again only adds new ones and never brings back one deleted since. Until the msg_tree flag is on, the
// app still changes the old lists, so a copy then brings edits and deletions along too.
const MSG_MOVE_CHATS = 5, MSG_MOVE_MESSAGES = 400;
const safeKey = s => String(s).replace(/[%.#$\/\[\]\u0000-\u001f\u007f]/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
const plainKey = s => String(s).replace(/%([0-9A-F]{2})/g, (all, h) => String.fromCharCode(parseInt(h, 16)));
const asList = v => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : []);
const asSet = v => { const o = {}; for (const n of asList(v)) if (n !== null && n !== undefined) o[n] = true; return o; };
const setList = o => o && typeof o === 'object' ? Object.keys(o).filter(k => o[k]).map(k => /^\d{1,15}$/.test(k) && !/^0\d/.test(k) ? Number(k) : k) : [];
const chatPath = k => encodeURIComponent(k);
// The same shape the app writes (mtEncode in js/core/messages.js); the test compares the two.
function storedMessage(m) {
  const o = JSON.parse(JSON.stringify(m));
  delete o.pending;
  o.time = Number(o.time) || 1;
  if (o.from === undefined || o.from === null) o.from = 0;
  o.seen = asSet(o.seen);
  const reactions = {};
  for (const [emoji, who] of Object.entries(o.reactions || {})) reactions[safeKey(emoji)] = asSet(who);
  o.reactions = reactions;
  const poll = o.cpoll || o.poll, votes = {};
  if (poll && typeof poll === 'object') asList(poll.options).forEach((opt, i) => { if (opt && typeof opt === 'object') { votes['o' + i] = asSet(opt.votes); delete opt.votes; } });
  o.votes = votes;
  o.o = (o.channelId || 'general') + '|' + o.time;
  return o;
}
function listedMessage(id, stored) {
  const m = JSON.parse(JSON.stringify(stored));
  m.id = plainKey(id); m.seen = setList(m.seen);
  if (m.reactions) m.reactions = Object.fromEntries(Object.entries(m.reactions).map(([e, who]) => [plainKey(e), setList(who)]));
  const poll = m.cpoll || m.poll;
  if (poll && typeof poll === 'object') { poll.options = asList(poll.options).filter(Boolean); poll.options.forEach((opt, i) => { opt.votes = setList((m.votes || {})['o' + i]); }); }
  delete m.votes; delete m.o;
  return m;
}
// Old messages by their new key. One without an id gets the same made-up id every time.
function oldMessages(chat) {
  const out = new Map();
  asList(chat && chat.messages).forEach((m, i) => { if (m && typeof m === 'object') { const id = m.id !== undefined && m.id !== null && m.id !== '' ? String(m.id) : 'old_' + (Number(m.time) || 0) + '_' + i; out.set(safeKey(id), { ...m, id }); } });
  return out;
}
async function shallowKeys(env, accessToken, path) {
  const r = await fetch(`${dbBaseUrl(env)}/${path}.json?shallow=true&access_token=${accessToken}`);
  if (!r.ok) throw busy('read failed: ' + path);
  return Object.keys((await r.json()) || {});
}
async function handleMigrateMessages(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  const mode = String(c.body.mode || ''), after = String(c.body.after || '');
  if (!['dry', 'copy', 'strip', 'restore'].includes(mode)) return jsonResp({ error: 'Bad mode' }, 400, corsHeaders);
  try {
    if (mode !== 'dry' && !(await devUnlocked(env, accessToken, c.claims))) return jsonResp({ error: 'Developer key needed' }, 403, corsHeaders);
    const inUse = mode === 'copy' && (await readJson(env, accessToken, 'admin_site/feature_flags/msg_tree')) !== true; // the old lists
    const keys = (await shallowKeys(env, accessToken, 'conversations')).filter(k => k !== 'conversations').sort();
    const todo = keys.filter(k => k > after);
    const sum = { chats: 0, old: 0, moved: 0, toCopy: 0, changed: 0, failed: 0, notSafe: 0, noMembers: 0 };
    let next = after, handled = 0;
    for (const k of todo) {
      if (sum.chats >= MSG_MOVE_CHATS || (handled && handled >= MSG_MOVE_MESSAGES)) break;
      const chat = await readJson(env, accessToken, `conversations/${chatPath(k)}`);
      next = k; sum.chats++;
      if (!chat || typeof chat !== 'object') continue;
      const old = oldMessages(chat);
      const mark = (await readJson(env, accessToken, `migration/messages/${chatPath(k)}`)) || {};
      const taken = mark.ids || {}, fresh = [...old.keys()].filter(id => !taken[id]);
      handled += old.size; sum.old += old.size; sum.moved += Object.keys(taken).length;
      if (mode === 'dry') { sum.toCopy += fresh.length; if (!chat.memberSet && !String(k).startsWith('dm_') && !asList(chat.participants).length && !asList(chat.members).length) sum.noMembers++; continue; }
      const up = {}, base = `chat_messages/${k}/`;
      try {
        if (mode === 'copy') {
          // While the old list is in use, or was again after a restore, what it says goes.
          const follow = mark.restored || (inUse && chat.msgTree !== true && !!mark.at);
          const take = follow ? [...old.keys()] : fresh;
          for (const id of take) { up[base + id] = storedMessage(old.get(id)); up[`migration/messages/${k}/ids/${id}`] = true; }
          if (follow) {
            // The app cuts a long list short, oldest first (from 500 messages; 100 in older versions). Anything
            // missing from a shorter list was deleted. In a longer one, older than the first could be either.
            const oldest = old.size < 100 ? 0 : Math.min(...[...old.values()].map(m => Number(m.time) || 1));
            const now = (await readJson(env, accessToken, `chat_messages/${chatPath(k)}`)) || {};
            for (const [id, m] of Object.entries(now)) if (taken[id] && !old.has(id) && m && m.time >= oldest) { up[base + id] = null; sum.changed++; }
            up[`migration/messages/${k}/restored`] = null;
          }
          if (!chat.memberSet) { const set = asSet(asList(chat.participants).length ? chat.participants : chat.members); if (Object.keys(set).length) up[`conversations/${k}/memberSet`] = set; }
          up[`migration/messages/${k}/at`] = Date.now();
          await patchRoot(env, accessToken, up);
          const there = new Set(await shallowKeys(env, accessToken, `chat_messages/${chatPath(k)}`));
          for (const id of take) { if (there.has(id)) sum.changed++; else sum.failed++; }
        } else if (mode === 'strip') {
          if (!chat.messages && chat.msgTree === true) continue;
          if (old.size && (fresh.length || mark.restored || !mark.at)) { sum.notSafe++; continue; }
          await patchRoot(env, accessToken, { [`conversations/${k}/messages`]: null, [`conversations/${k}/msgTree`]: true });
          sum.changed += old.size;
        } else {
          const now = (await readJson(env, accessToken, `chat_messages/${chatPath(k)}`)) || {};
          if (!mark.at && !Object.keys(now).length) continue; // never copied: its old list is still the only one
          const list = Object.entries(now).filter(([, m]) => m && typeof m.time === 'number').map(([id, m]) => listedMessage(id, m)).sort((a, b) => a.time - b.time);
          // Sent the old way since the last copy: only on the old list, so they stay.
          for (const id of fresh) list.push(old.get(id));
          list.sort((a, b) => (a.time || 0) - (b.time || 0));
          up[`conversations/${k}/messages`] = list; up[`conversations/${k}/msgTree`] = null;
          up[`migration/messages/${k}/at`] = Date.now();
          up[`migration/messages/${k}/restored`] = true;
          for (const m of list) up[`migration/messages/${k}/ids/${safeKey(m.id)}`] = true;
          await patchRoot(env, accessToken, up);
          sum.changed += list.length;
        }
      } catch (e) { sum.failed++; }
    }
    return jsonResp({ ok: sum.failed === 0, mode, ...sum, total: keys.length, next, done: !todo.length || next === todo[todo.length - 1] }, 200, corsHeaders);
  } catch (e) { return jsonResp({ error: 'Could not complete' }, 502, corsHeaders); }
}
// A big backup outlasts the five-minute window, so the first page hands out a 30-minute pass
// that only reads the same export, for the same sign-in.
const EXPORT_TICKET_MS = 30 * 60 * 1000;
async function exportTicket(env, claims, exp) { return exp + '.' + _hex(await _hmac(env.SERVICE_ACCOUNT_JSON, 'export|' + claims.number + '|' + (claims.auth_time || 0) + '|' + exp)); }
async function exportTicketOk(env, claims, ticket) {
  const exp = Number(String(ticket || '').split('.')[0]);
  return exp > Date.now() && await safeEqual(String(ticket), await exportTicket(env, claims, exp));
}
async function handleLockdownExport(req, env, corsHeaders) {
  const accessToken = await getAccessToken(env.SERVICE_ACCOUNT_JSON);
  const c = await parentCaller(req, env, corsHeaders, accessToken); if (c.err) return c.err;
  if (c.claims.number !== OWNER_NUMBER) return jsonResp({ error: 'Owner only' }, 403, corsHeaders);
  try {
    const b = c.body || {};
    const unlocked = await devUnlocked(env, accessToken, c.claims);
    if (!unlocked && !(b.node && await exportTicketOk(env, c.claims, b.ticket))) return jsonResp({ error: 'Developer key needed' }, 403, corsHeaders);
    if (!b.node) {
      const sr = await fetch(`${dbBaseUrl(env)}/.json?shallow=true&access_token=${accessToken}`);
      if (!sr.ok) return jsonResp({ error: 'read-failed' }, 502, corsHeaders);
      const nodes = Object.keys((await sr.json()) || {}).filter(n => n !== 'lockdown' && n !== 'lockdown_private').sort();
      return jsonResp({ ok: true, nodes, ticket: await exportTicket(env, c.claims, Date.now() + EXPORT_TICKET_MS) }, 200, corsHeaders);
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
