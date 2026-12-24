// Sits in front of the meeting, file-scan and Google-check Workers. Their own code
// is uploaded next to this as worker.js and is not changed.
//   GUARD_MODE     'livekit' | 'scan' | 'google'
//   GUARD_ENFORCE  '1' requires sign-in (livekit and scan). Unset: rate limit only.
//   LIMITER        Cloudflare rate limiting binding
import app from './worker.js';

const PROJECT = 'socloudybro-b8606';
const ORIGIN = 'https://socloudybro.vercel.app';
const JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const cors = {
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const refuse = (status, message) => new Response(JSON.stringify({ status: status === 429 ? 'rate_limited' : 'error', message }),
  { status, headers: { 'Content-Type': 'application/json', ...cors } });
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const part = s => JSON.parse(new TextDecoder().decode(bytes(s)));

// The claims of a genuine, unexpired SCB sign-in, or null.
export async function signedIn(request) {
  try {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
    const [h, p, sig] = token.split('.');
    const header = part(h), claims = part(p), now = Date.now() / 1000;
    if (header.alg !== 'RS256' || claims.aud !== PROJECT || claims.iss !== 'https://securetoken.google.com/' + PROJECT) return null;
    if (!(claims.exp > now) || !claims.sub || claims.firebase?.sign_in_provider !== 'custom' || !claims.number) return null;
    const jwk = (await (await fetch(JWKS, { cf: { cacheTtl: 3600, cacheEverything: true } })).json()).keys.find(k => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(sig), new TextEncoder().encode(h + '.' + p)) ? claims : null;
  } catch (e) { return null; }
}

// Video calls (VC-) hold 30 people, streams (ST-) 50, meetings 40. The meeting server enforces
// the number written into the pass that creates a room, and every pass carries it.
export const roomLimit = room => /^VC-/.test(String(room)) ? 30 : /^ST-/.test(String(room)) ? 50 : 40;
const b64url = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function capRoom(response, secret) {
  if (!response.ok || !secret) return response;
  try {
    const data = await response.clone().json();
    const [head, body] = String(data.token).split('.');
    const claims = part(body);
    claims.roomConfig = { maxParticipants: roomLimit(claims.video.room) };
    const signing = head + '.' + b64url(new TextEncoder().encode(JSON.stringify(claims)));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signing));
    return new Response(JSON.stringify({ ...data, token: signing + '.' + b64url(new Uint8Array(signature)) }),
      { status: response.status, headers: response.headers });
  } catch (e) {
    console.warn('room limit not added:', e.message);   // calls keep working on the plain pass
    return response;
  }
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    let who = null;
    if (env.GUARD_MODE !== 'google') {
      who = await signedIn(request);
      if (env.GUARD_ENFORCE === '1') {
        if (!who) return refuse(401, 'Sign in first');
        // A meeting pass is only ever for yourself.
        if (env.GUARD_MODE === 'livekit' && request.method === 'POST') {
          let body = null; try { body = await request.clone().json(); } catch (e) {}
          if (!body || !new RegExp('^' + Number(who.number) + '(-[a-z0-9-]{1,20})?$').test(String(body.identity))) return refuse(403, 'That is not your number');
        }
      }
    }
    if (env.LIMITER) {
      const key = who ? 'u' + who.number : 'ip' + (request.headers.get('CF-Connecting-IP') || '');
      if (!(await env.LIMITER.limit({ key })).success) return refuse(429, 'Too many requests. Try again in a minute.');
    }
    const response = await app.fetch(request, env, ctx);
    return env.GUARD_MODE === 'livekit' ? capRoom(response, env.LIVEKIT_API_SECRET) : response;
  },
};
