// Video calls: DMs and groups. Streams: groups and servers, 30 and 50 people, a private code carried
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
    const { p, errs } = await openApp(b, { viewport, media: true, touch: label === 'phone' });
    const asked = [];
    await p.route('**/socloudybro-livekit-token-proxy**', r => { if (r.request().method() === 'POST') asked.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ status: 'ok', token: 'T' }) }); });
    await p.evaluate(FAKE_LK);
    await p.evaluate(async () => {
      for (const u of usersCache) if (u.number !== me.number) { const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']); u.pubkey = JSON.stringify(await crypto.subtle.exportKey('jwk', k.publicKey)); }
    });
    const open = key => p.evaluate(k => openChat(contacts.find(c => c.key === k)), key);
    const visible = id => p.evaluate(id => getComputedStyle(document.getElementById(id)).display !== 'none', id);
    await open('dm_1111_2222'); await p.waitForTimeout(500);
    ok('a direct message offers a video call but no stream', await visible('video-call-btn') && !(await visible('stream-btn')));
    ok('no stream can be started in a direct message', await p.evaluate(async () => { await startLive('stream'); return meetingState === null; }));
    await open('dm_1111_4444'); await p.waitForTimeout(300);
    ok('no buttons on a message request', !(await visible('video-call-btn')) && !(await visible('stream-btn')));
    await open('grp_one'); await p.waitForTimeout(500);
    ok('a group offers both', await visible('video-call-btn') && (label === 'phone' || await visible('stream-btn')));
    ok('a server offers a stream but no video call', await p.evaluate(() => { const s = { ...activeConvo, isServer: true }; return liveAllowedIn(s, 'stream') && !liveAllowedIn(s, 'video'); }));
    const header = await p.evaluate(() => { const h = document.getElementById('chat-header'); return h.scrollWidth - h.clientWidth; });
    ok('the header still fits', header <= 1, header);
    if (label === 'phone') {
      await open('dm_1111_2222'); await p.waitForTimeout(300);
      await p.click('#chat-header [onclick^="toggleHeaderMenu"]');
      ok('a direct message menu has no Stream; Lock chat stays', !(await p.isVisible('#menu-stream-item')) && await p.isVisible('#menu-lock-item') && !(await p.isVisible('#stream-btn')));
      await p.evaluate(() => hideHeaderMenu());
      await open('grp_one'); await p.waitForTimeout(300);
      await p.click('#chat-header [onclick^="toggleHeaderMenu"]');
      ok('narrow phones keep a group\'s Stream in More options', await p.isVisible('#menu-stream-item') && !(await p.isVisible('#stream-btn')));
      await p.evaluate(() => hideHeaderMenu());
    }

    await open('dm_1111_2222'); await p.waitForTimeout(400);
    await p.click('#video-call-btn');
    await p.waitForFunction(() => meetingState, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(900);
    const st = await p.evaluate(() => meetingState && { kind: meetingState.kind, max: meetingState.max, id: meetingState.id, count: document.getElementById('scb-meeting-count').textContent });
    ok('video call opens with a limit of 30', st && st.kind === 'video' && st.max === 30 && st.count === '1 / 30', st);
    ok('the room code is random and private', st && /^VC-[A-Z2-9-]{14}$/.test(st.id), st && st.id);
    const stored = await p.evaluate(id => ({ all: JSON.stringify(__fake.get('conversations/dm_1111_2222')), meetings: __fake.get('syntax_meetings'), id }), st && st.id);
    ok('the code is not stored readable, and nothing goes under syntax_meetings', !stored.all.includes(stored.id) && /"live":\{"kind":"video","id":"[A-Z2-9-]+","room":\{/.test(stored.all) && !stored.meetings, stored.meetings);
    await p.evaluate(() => { const r = __lk.rooms[0]; r.emit('pc', { identity: '2222', name: 'Bob' }); });
    ok('a second person adds a tile', await p.evaluate(() => document.querySelectorAll('.scb-meet-tile').length === 2));
    await p.fill('#scb-meeting-chat-input', 'can you hear me'); await p.click('#scb-meeting-chat-send'); await p.waitForTimeout(900);
    ok('room chat is the chat itself, sealed like any message', await p.evaluate(() => /can you hear me/.test(document.getElementById('scb-meeting-chat-log').textContent) && !JSON.stringify(__fake.get('conversations/dm_1111_2222')).includes('can you hear me')));
    // Bob stays in the call after Alice leaves.
    await p.evaluate(async () => { const id = convosCache.find(x => x.key === 'dm_1111_2222').messages.find(m => m.live).live.id; await fbdb.ref('calls/live_' + id + '/bob').set(true); });
    await p.evaluate(() => leaveMeeting()); await p.waitForTimeout(200);
    ok('the card offers to join', await p.isVisible('.live-card .live-join'));
    await p.click('.live-card .live-join'); await p.waitForTimeout(900);
    ok('joining from the card opens the same room', await p.evaluate(id => meetingState && meetingState.id === id, st && st.id));
    await p.evaluate(() => leaveMeeting());

    await open('grp_one'); await p.waitForTimeout(400);
    await p.evaluate(() => { __lk.preload = 30; }); await p.click('#video-call-btn'); await p.waitForTimeout(900);
    ok('a 31st person is refused and nothing is announced', await p.evaluate(() => meetingState === null && !JSON.stringify(__fake.get('conversations/grp_one')).includes('"live"')));
    await p.evaluate(() => { __lk.preload = 50; document.getElementById('toast').innerHTML = ''; return startLive('stream'); }); await p.waitForTimeout(900);
    ok('a 51st person cannot open a stream', await p.evaluate(() => meetingState === null && !JSON.stringify(__fake.get('conversations/grp_one')).includes('"live"')));
    await p.evaluate(() => { __lk.preload = 0; document.getElementById('toast').innerHTML = ''; });   // phones show toasts over the header

    if (label === 'phone') await p.evaluate(() => startLive('stream')); else await p.click('#stream-btn');
    await p.waitForTimeout(900);
    ok('stream room opens, for 50 people', await p.evaluate(() => meetingState && meetingState.kind === 'stream' && meetingState.max === 50 && document.getElementById('scb-meeting-room').classList.contains('kind-stream')));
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
    // Someone else's stream: watch only. Its host is still in it.
    await p.evaluate(async () => { const id = convosCache.find(x => x.key === 'grp_one').messages.find(m => m.live && m.live.kind === 'stream').live.id; await fbdb.ref('calls/live_' + id + '/host').set(true); });
    await p.evaluate(async () => {
      const c = convosCache.find(x => x.key === 'grp_one'), m = c.messages.find(x => x.live && x.live.kind === 'stream');
      m.from = 3333; lastMsgHash = ''; renderMessages(c.messages);
    });
    const published = await p.evaluate(() => __lk.published);
    await p.click('.live-card .live-join'); await p.waitForTimeout(900);
    ok('watching publishes nothing and has no camera controls', await p.evaluate(n => meetingState && meetingState.viewer && __lk.published === n && !document.querySelector('.scb-meet-tile') && getComputedStyle(document.getElementById('scb-meet-cam-btn')).display === 'none', published));
    await p.evaluate(() => leaveMeeting());
    ok('leaving resets the room for ordinary meetings', await p.evaluate(() => !document.getElementById('scb-meeting-room').classList.contains('live')));
    // -- ringing, ended, camera --
    await p.evaluate(async () => { document.getElementById('toast').innerHTML = ''; await openChat(contacts.find(c => c.key === 'dm_1111_2222')); });
    const incoming = (key, from, id, kind = 'video') => p.evaluate(async ([key, from, id, kind]) => {
      __fake.seed({ ['calls/live_' + id + '/dev1']: true }); await fbdb.ref('calls/live_' + id + '/dev1').set(true);
      const c = convosCache.find(x => x.key === key), aes = await getConvoAesKey(c);
      // Sealed with the chat's key where it has one, like a real card.
      const code = (kind === 'video' ? 'VC-' : 'ST-') + 'AAAA-BBBB-CCCC', room = aes ? await aesEnc(aes, code) : null;
      c.messages.push({ id, from, time: Date.now(), seen: [], text: enc('x'), live: room ? { kind, id, room } : { kind, id, code: enc(code) } });
      await saveConvos();
      checkIncomingMessages();
    }, [key, from, id, kind]);
    const ringing = () => p.evaluate(() => !!_liveRing && getComputedStyle(document.getElementById('live-ring-modal')).display !== 'none');
    await incoming('dm_1111_2222', 2222, 'RINGONE'); await p.waitForTimeout(400);
    ok('an incoming video call rings', await ringing() && await p.evaluate(() => /Bob/.test(document.getElementById('live-ring-name').textContent)));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    ok('Escape ignores it, and it does not ring again', await p.evaluate(() => { checkIncomingMessages(); return !_liveRing; }));
    await incoming('grp_one', 3333, 'RINGTWO'); await p.waitForTimeout(400);
    await p.click('#live-ring-join'); await p.waitForTimeout(1200);
    ok('Join on the ring enters the call', await p.evaluate(() => meetingState && meetingState.id === 'VC-AAAA-BBBB-CCCC' && !_liveRing));
    await p.waitForFunction(() => Object.keys(__fake.get('calls/live_RINGTWO') || {}).length === 2, null, { timeout: 8000 }).catch(() => {});
    ok('being in a call is marked, without a number or the code', await p.evaluate(() => { const v = __fake.get('calls/live_RINGTWO'); return Object.keys(v).length === 2 && !JSON.stringify(v).match(/1111|VC-/); }));
    await p.evaluate(() => leaveMeeting()); await p.waitForTimeout(300);
    ok('leaving clears the mark', await p.evaluate(() => Object.keys(__fake.get('calls/live_RINGTWO')).join() === 'dev1'));
    const foot = () => p.evaluate(() => { const c = [...document.querySelectorAll('.bubble.live-card')].pop(); return c.querySelector('.live-ended') ? 'ended' : c.querySelector('.live-join') ? 'join' : 'none'; });
    await p.evaluate(async () => { await openChat(contacts.find(c => c.key === 'grp_one')); lastMsgHash = ''; renderMessages(convosCache.find(x => x.key === 'grp_one').messages); });
    await p.waitForTimeout(300);
    ok('the card offers to join while someone is in it', await foot() === 'join');
    await p.evaluate(() => fbdb.ref('calls/live_RINGTWO/dev1').remove()); await p.waitForTimeout(300);
    ok('the card says Ended once everyone has left', await foot() === 'ended');
    await incoming('grp_one', 3333, 'RINGTHREE'); await p.waitForTimeout(300);
    await p.evaluate(() => fbdb.ref('calls/live_RINGTHREE/dev1').remove()); await p.waitForTimeout(300);
    ok('it stops ringing when the caller gives up', await p.evaluate(() => !_liveRing));
    await incoming('grp_one', 3333, 'STREAMFOUR', 'stream'); await p.waitForTimeout(300);
    ok('a stream does not ring', !(await ringing()));
    await p.evaluate(() => { mutedChats.grp_one = 'muted'; }); await incoming('grp_one', 3333, 'RINGFIVE'); await p.waitForTimeout(300);
    ok('a muted chat does not ring', !(await ringing()));
    await p.evaluate(() => { delete mutedChats.grp_one; _liveRung.add('RINGFIVE'); document.getElementById('toast').innerHTML = ''; });

    await p.evaluate(() => startLive('video')); await p.waitForTimeout(1200);
    const vis = id => p.isVisible(id);
    ok(label === 'phone' ? 'phones can flip the camera' : 'no flip button with a mouse', (await vis('#scb-meet-flip-btn')) === (label === 'phone'));
    const before = await p.evaluate(() => meetingState.localStream.getVideoTracks()[0].id);
    await p.evaluate(() => flipMeetingCamera()); await p.waitForTimeout(600);
    ok('flipping keeps one live camera in the call', await p.evaluate(id => { const t = meetingState.localStream.getVideoTracks(); return t.length === 1 && t[0].id !== id && t[0].readyState === 'live'; }, before));
    await p.evaluate(() => { leaveMeeting(); document.getElementById('toast').innerHTML = ''; });
    ok('a full room refused by the meeting server says so', await p.evaluate(async () => {
      const Room = LivekitClient.Room, connect = Room.prototype.connect;
      Room.prototype.connect = async () => { throw new Error('room has exceeded its max participants'); };
      await startLive('video'); Room.prototype.connect = connect;
      return meetingState === null && /full/.test(document.getElementById('toast').textContent);
    }));
    ok('no script errors', !errs.length, errs);
    await p.context().close();
  }
  await b.close();
  console.log(failed ? failed + ' FAILED' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
