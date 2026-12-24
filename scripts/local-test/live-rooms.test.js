// Video calls and streams: DMs and groups only, 30 people, a private code carried
// encrypted in the chat, screen and camera as separate tiles, the chat's own
// messages in the room. LiveKit is a stand-in; nothing live is touched.
const { chromium } = require('playwright');
const { openApp } = require('./app-helper');
let failed = 0;
const ok = (name, cond, extra) => { console.log((cond ? '  PASS ' : '  FAIL ') + name + (cond || extra === undefined ? '' : ' -> ' + JSON.stringify(extra))); if (!cond) failed++; };
const FAKE_LK = () => {
  window.__lk = { rooms: [], published: 0, preload: 0 };
  class FakeRoom {
    constructor() { this.h = {}; this.remoteParticipants = new Map(); window.__lk.rooms.push(this);
      this.localParticipant = { publishTrack: async () => { window.__lk.published++; }, setScreenShareEnabled: async () => {},
        trackPublications: new Map([['s', { source: 'screen_share', track: { mediaStreamTrack: document.createElement('canvas').captureStream().getVideoTracks()[0] } }]]) }; }
    on(ev, fn) { (this.h[ev] = this.h[ev] || []).push(fn); return this; }
    emit(ev, ...a) { (this.h[ev] || []).forEach(f => f(...a)); }
    async connect() { for (let i = 0; i < window.__lk.preload; i++) this.remoteParticipants.set('p' + i, { identity: 'p' + i, name: 'P' + i }); }
    disconnect() { this.gone = true; }
  }
  window.LivekitClient = { Room: FakeRoom, Track: { Source: { ScreenShare: 'screen_share' } }, RoomEvent: { TrackSubscribed: 'ts', TrackUnsubscribed: 'tu', ParticipantConnected: 'pc', ParticipantDisconnected: 'pd', Disconnected: 'dc', LocalTrackUnpublished: 'lu' } };
};

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  for (const [label, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 780 }]]) {
    console.log(label);
    const { p, errs } = await openApp(b, { viewport, media: true });
    const asked = [];
    await p.route('**/socloudybro-livekit-token-proxy**', r => { if (r.request().method() === 'POST') asked.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ status: 'ok', token: 'T' }) }); });
    await p.evaluate(FAKE_LK);
    await p.evaluate(async () => {
      for (const u of usersCache) if (u.number !== me.number) { const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']); u.pubkey = JSON.stringify(await crypto.subtle.exportKey('jwk', k.publicKey)); }
    });
    const open = key => p.evaluate(k => openChat(contacts.find(c => c.key === k)), key);
    const shown = () => p.evaluate(label => (label === 'phone' ? ['video-call-btn'] : ['video-call-btn', 'stream-btn']).every(id => getComputedStyle(document.getElementById(id)).display !== 'none'), label);
    await open('dm_1111_2222'); await p.waitForTimeout(500);
    ok('buttons show in a direct message', await shown());
    await open('dm_1111_4444'); await p.waitForTimeout(300);
    ok('no buttons on a message request', !(await shown()));
    await open('grp_one'); await p.waitForTimeout(500);
    ok('buttons show in a group', await shown());
    const header = await p.evaluate(() => { const h = document.getElementById('chat-header'); return h.scrollWidth - h.clientWidth; });
    ok('the header still fits', header <= 1, header);
    if (label === 'phone') {
      await open('dm_1111_2222'); await p.waitForTimeout(300);
      await p.click('#chat-header [title="More options"]');
      ok('narrow phones keep Stream and Lock chat in More options', await p.isVisible('#menu-stream-item') && await p.isVisible('#menu-lock-item') && !(await p.isVisible('#stream-btn')));
      await p.evaluate(() => hideHeaderMenu());
    }

    await open('dm_1111_2222'); await p.waitForTimeout(400);
    await p.click('#video-call-btn'); await p.waitForTimeout(900);
    const st = await p.evaluate(() => meetingState && { kind: meetingState.kind, max: meetingState.max, id: meetingState.id, count: document.getElementById('scb-meeting-count').textContent });
    ok('video call opens with a limit of 30', st && st.kind === 'video' && st.max === 30 && st.count === '1 / 30', st);
    ok('the room code is random and private', st && /^VC-[A-Z2-9-]{14}$/.test(st.id), st && st.id);
    const stored = await p.evaluate(id => ({ all: JSON.stringify(__fake.get('conversations/dm_1111_2222')), meetings: __fake.get('syntax_meetings'), id }), st && st.id);
    ok('the code is not stored readable, and nothing goes under syntax_meetings', !stored.all.includes(stored.id) && /"live":\{"kind":"video","room":\{/.test(stored.all) && !stored.meetings, stored.meetings);
    await p.evaluate(() => { const r = __lk.rooms[0]; r.emit('pc', { identity: '2222', name: 'Bob' }); });
    ok('a second person adds a tile', await p.evaluate(() => document.querySelectorAll('.scb-meet-tile').length === 2));
    await p.fill('#scb-meeting-chat-input', 'can you hear me'); await p.click('#scb-meeting-chat-send'); await p.waitForTimeout(900);
    ok('room chat is the chat itself, sealed like any message', await p.evaluate(() => /can you hear me/.test(document.getElementById('scb-meeting-chat-log').textContent) && !JSON.stringify(__fake.get('conversations/dm_1111_2222')).includes('can you hear me')));
    await p.evaluate(() => leaveMeeting()); await p.waitForTimeout(200);
    ok('the card offers to join', await p.isVisible('.live-card .live-join'));
    await p.click('.live-card .live-join'); await p.waitForTimeout(900);
    ok('joining from the card opens the same room', await p.evaluate(id => meetingState && meetingState.id === id, st && st.id));
    await p.evaluate(() => leaveMeeting());

    await open('grp_one'); await p.waitForTimeout(400);
    await p.evaluate(() => { __lk.preload = 30; }); await p.click('#video-call-btn'); await p.waitForTimeout(900);
    ok('a 31st person is refused and nothing is announced', await p.evaluate(() => meetingState === null && !JSON.stringify(__fake.get('conversations/grp_one')).includes('"live"')));
    await p.evaluate(() => { __lk.preload = 0; document.getElementById('toast').innerHTML = ''; });   // phones show toasts over the header

    if (label === 'phone') await p.evaluate(() => startLive('stream')); else await p.click('#stream-btn');
    await p.waitForTimeout(900);
    ok('stream room opens', await p.evaluate(() => meetingState && meetingState.kind === 'stream' && document.getElementById('scb-meeting-room').classList.contains('kind-stream')));
    await p.click('#scb-meet-screen-btn'); await p.waitForTimeout(600);
    ok('screen and camera are separate tiles', await p.evaluate(() => document.querySelectorAll('.scb-meet-tile').length === 2 && document.querySelectorAll('.scb-meet-tile.screen').length === 1));
    const width = () => p.evaluate(() => document.querySelector('.scb-meet-tile:not(.screen)').getBoundingClientRect().width);
    const small = await width();
    await p.evaluate(() => { const el = document.getElementById('live-cam-size'); el.value = 46; el.oninput(); });
    ok('camera size can be changed', (await width()) > small * 1.4, [small, await width()]);
    if (label === 'desktop') {
      await p.evaluate(() => { const el = document.getElementById('live-chat-size'); el.value = 420; el.oninput(); });
      ok('chat size can be changed', await p.evaluate(() => Math.round(document.getElementById('scb-meeting-chat').getBoundingClientRect().width) === 420));
    }
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/live-' + label + '.png' });
    await p.click('#live-chat-toggle');
    ok('chat can be hidden', !(await p.isVisible('#scb-meeting-chat')));
    await p.evaluate(() => leaveMeeting());
    // Someone else's stream: watch only.
    await p.evaluate(async () => {
      const c = convosCache.find(x => x.key === 'grp_one'), m = c.messages.find(x => x.live && x.live.kind === 'stream');
      m.from = 3333; lastMsgHash = ''; renderMessages(c.messages);
    });
    const published = await p.evaluate(() => __lk.published);
    await p.click('.live-card .live-join'); await p.waitForTimeout(900);
    ok('watching publishes nothing and has no camera controls', await p.evaluate(n => meetingState && meetingState.viewer && __lk.published === n && !document.querySelector('.scb-meet-tile') && getComputedStyle(document.getElementById('scb-meet-cam-btn')).display === 'none', published));
    await p.evaluate(() => leaveMeeting());
    ok('leaving resets the room for ordinary meetings', await p.evaluate(() => !document.getElementById('scb-meeting-room').classList.contains('live')));
    ok('no script errors', !errs.length, errs);
    await p.context().close();
  }
  await b.close();
  console.log(failed ? failed + ' FAILED' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
