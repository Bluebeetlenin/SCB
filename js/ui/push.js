// Alerts while the app is closed (Web Push). The push has no content: sw.js shows a
// fixed line, and the Worker (/push/*) decides who gets one. Loaded after the other
// files because it wraps their save and settings functions.
const PUSH_FLAG = 'scb_push'; // the account number that switched alerts on in this browser
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushWanted = () => { try { return !!me && localStorage.getItem(PUSH_FLAG) === String(me.number); } catch (e) { return false; } };
const pushUrl = route => MINT_TOKEN_ENDPOINT.replace(/mint-token$/, 'push/' + route);
async function pushPost(route, body) {
  const user = firebase.auth().currentUser;
  if (!user || user.isAnonymous) throw new Error('Sign out and back in first.');
  const res = await fetch(pushUrl(route), { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, idToken: await user.getIdToken() }), signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Please try again.');
  return data;
}
async function pushBrowserSub() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
// What the Worker needs to stay quiet when this device would.
function pushPrefs() {
  const minutes = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  return {
    muted: Object.keys(mutedChats || {}).filter(k => notifLevel(k) !== 'all'),
    quiet: quietHours && quietHours.enabled ? { from: minutes(quietHours.start), to: minutes(quietHours.end), offset: new Date().getTimezoneOffset() } : null,
  };
}
// Sends this device's current choice to the Worker. Do Not Disturb takes it off the list.
async function pushSync() {
  if (!pushSupported() || !pushWanted()) return;
  try {
    const sub = await pushBrowserSub();
    if (sub) await pushPost('subscribe', { endpoint: sub.endpoint, off: !!dndEnabled, ...pushPrefs() });
    // The browser can drop a subscription by itself: make a new one, or show the switch as off.
    else if (Notification.permission === 'granted') await pushEnable();
    else { await pushForget(); const box = document.getElementById('push-toggle'); if (box) box.checked = false; }
  } catch (e) { console.warn('alert settings not saved', e.message); }
}
async function pushEnable() {
  if (!pushSupported()) throw new Error('This browser can\'t do that. On an iPhone, add the app to your Home Screen first.');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked for this site in your browser settings.');
  await navigator.serviceWorker.register('sw.js');
  const reg = await navigator.serviceWorker.ready;
  const res = await fetch(pushUrl('key'), { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('Please try again.');
  const key = atob((await res.json()).key.replace(/-/g, '+').replace(/_/g, '/'));
  const sub = await reg.pushManager.getSubscription() ||
    await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(key, c => c.charCodeAt(0)) });
  await pushPost('subscribe', { endpoint: sub.endpoint, off: !!dndEnabled, ...pushPrefs() });
  localStorage.setItem(PUSH_FLAG, String(me.number));
}
// Also used at sign-out: a browser with no subscription can't be alerted for the old account.
async function pushForget() {
  try {
    localStorage.removeItem(PUSH_FLAG);
    if (!pushSupported()) return;
    const sub = await pushBrowserSub();
    if (!sub) return;
    // Unsubscribe first: sign-out reloads the page and may not wait for the server.
    await sub.unsubscribe();
    await pushPost('subscribe', { endpoint: sub.endpoint, off: true });
  } catch (e) { console.warn('alerts not switched off', e.message); }
}
async function pushToggle(box) {
  box.disabled = true;
  try {
    if (box.checked) await pushEnable();
    else await pushForget();
  } catch (e) { showToast('Could not save', e.message); }
  box.checked = pushWanted();
  box.disabled = false;
}

// Account deletion removes the records for every device, not only this one.
async function pushClearAll() {
  await pushPost('subscribe', { off: true, all: true }).catch(e => console.warn('alert records not cleared', e.message));
  await pushForget();
}

// After a save, tell the Worker about chats where my own new message just went out.
const _pushTold = new Set();
function pushAfterSave() {
  if (!me || me.shadowMuted || !convosCache) return;
  convosCache.forEach(c => {
    const last = c && c.messages && c.messages[c.messages.length - 1];
    if (!last || last.from !== me.number || last.pending || last.quarantined || last.type === 'system') return;
    if (!(Date.now() - last.time < 60000) || _pushTold.has(last.id) || isSelfKey(c.key)) return;
    _pushTold.add(last.id);
    pushPost('notify', { chat: c.key }).catch(e => console.warn('no alert sent', e.message));
  });
}
const _pushSave = saveConvos;
saveConvos = async function (...args) { const out = await _pushSave.apply(this, args); pushAfterSave(); return out; };
const _pushLevel = setNotifLevel;
setNotifLevel = function (...args) { _pushLevel.apply(this, args); pushSync(); };
const _pushDnd = toggleDND;
toggleDND = function (...args) { _pushDnd.apply(this, args); pushSync(); };
const _pushQuiet = saveQuietHours;
saveQuietHours = function (...args) { _pushQuiet.apply(this, args); pushSync(); };
const _pushStart = startPoll;
startPoll = function (...args) {
  _pushStart.apply(this, args);
  const box = document.getElementById('push-toggle');
  if (box) { box.checked = pushWanted(); box.onchange = () => pushToggle(box); }
  pushSync();
};
