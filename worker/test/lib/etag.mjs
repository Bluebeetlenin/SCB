// The Worker's rate limiter reads with an ETag and writes conditionally, as the real database allows.
// Importing this gives any fake fetch a test installs the same header.
const wrap = f => async (url, init = {}) => {
  const res = await f(url, init);
  if (!(init.headers && init.headers['X-Firebase-ETag']) || res.headers.get('ETag')) return res;
  const headers = new Headers(res.headers); headers.set('ETag', 'test');
  return new Response(await res.text(), { status: res.status, headers });
};
let current = wrap(globalThis.fetch);
Object.defineProperty(globalThis, 'fetch', { configurable: true, get: () => current, set: f => { current = wrap(f); } });
