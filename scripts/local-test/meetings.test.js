// Meetings (LiveKit path, mesh fallback, limits, leave/rejoin). Nothing live is touched:
// the LiveKit SDK is a stand-in, the token proxy is answered locally, camera and mic are fake.
// Run: node scripts/local-test/meetings.test.js
const { chromium } = require('playwright'); const s = require('./serve'); const fs = require('fs');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const FAKE_LK = `
window.__lk = { rooms: [], published: 0 };
class FakeRoom {
  constructor(o){ this.o=o; this.h={}; this.remoteParticipants=new Map(); this.disconnected=false; window.__lk.rooms.push(this);
    this.localParticipant={ publishTrack: async t=>{ window.__lk.published++; } }; }
  on(ev,fn){ (this.h[ev]=this.h[ev]||[]).push(fn); return this; }
  emit(ev,...a){ (this.h[ev]||[]).forEach(f=>f(...a)); }
  async connect(url,token){ this.url=url; this.token=token; if(window.__lk.failConnect) throw new Error('connect refused'); if(window.__lk.preload) for(let i=0;i<window.__lk.preload;i++) this.remoteParticipants.set('p'+i,{identity:'p'+i,name:'P'+i}); }
  disconnect(){ this.disconnected=true; }
}
window.LivekitClient = { Room: FakeRoom, RoomEvent: { TrackSubscribed:'ts', TrackUnsubscribed:'tu', ParticipantConnected:'pc', ParticipantDisconnected:'pd', Disconnected:'dc' } };`;

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  async function open(tokenReply) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['camera', 'microphone'] });
    const p = await ctx.newPage(); const errs = [], reqs = [];
    p.on('pageerror', e => errs.push(e.message));
    await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
    await p.addInitScript(FAKE_LK);   // the app only fetches the real library when it is missing
    await p.route('**/socloudybro-livekit-token-proxy.steveemil7.workers.dev/**', r => { reqs.push(JSON.parse(r.request().postData() || '{}')); const t = tokenReply || { status: 200, body: { status: 'ok', token: 'TOKEN' } }; return r.fulfill({ status: t.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(t.body) }); });
    await p.route('https://socloudybro-livekit-token-proxy.steveemil7.workers.dev', r => { reqs.push(JSON.parse(r.request().postData() || '{}')); const t = tokenReply || { status: 200, body: { status: 'ok', token: 'TOKEN' } }; return r.fulfill({ status: t.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(t.body) }); });
    await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(1800);
    return { p, ctx, errs, reqs };
  }
  const state = p => p.evaluate(() => meetingState ? { mode: meetingState.mode, peers: Object.keys(meetingState.peers).length } : null);
  const tiles = p => p.evaluate(() => document.querySelectorAll('#scb-meeting-grid .scb-meet-tile').length);
  const roomVisible = p => p.evaluate(() => document.getElementById('scb-meeting-room').classList.contains('visible'));
  const toastText = p => p.evaluate(() => document.body.innerText);

  console.log('LiveKit path');
  { const { p, ctx, errs, reqs } = await open();
    ok(await p.evaluate(() => livekitConfigured()), 'LiveKit counts as configured when the SDK is present');
    await p.evaluate(() => joinMeeting('abc-123_X')); await p.waitForTimeout(500);
    const st = await state(p);
    ok(st && st.mode === 'livekit', 'joining uses LiveKit');
    ok(reqs.length === 1 && reqs[0].room === 'abc-123_X' && /^[A-Za-z0-9_-]{1,64}$/.test(reqs[0].identity) && reqs[0].name, 'the token request carries room, identity and name');
    ok(await p.evaluate(() => __lk.rooms[0].token === 'TOKEN' && /^wss:\/\/.+livekit\.cloud$/.test(__lk.rooms[0].url)), 'the room connects to the LiveKit address with the token');
    ok(await p.evaluate(() => __lk.published) >= 1, 'my camera and mic tracks are published');
    ok(await roomVisible(p) && (await tiles(p)) === 1, 'the meeting room opens with my own tile');
    await p.evaluate(() => { const r = __lk.rooms[0]; r.emit('pc', { identity: '77', name: 'Sam' }); });
    ok((await tiles(p)) === 2 && /Sam/.test(await p.evaluate(() => document.getElementById('scb-meeting-grid').innerText)), 'a person joining adds a tile with their name');
    ok(/2 \/ 40/.test(await p.evaluate(() => document.getElementById('scb-meeting-count').textContent)), 'the counter shows 2 of the LiveKit limit (40)');
    await p.evaluate(() => { const r = __lk.rooms[0]; r.emit('pd', { identity: '77' }); });
    ok((await tiles(p)) === 1, 'a person leaving removes their tile');
    await p.evaluate(() => joinMeeting('another'));  await p.waitForTimeout(200);
    ok(/Already in a meeting/.test(await toastText(p)) && (await p.evaluate(() => __lk.rooms.length)) === 1, 'joining a second meeting is refused');
    await p.evaluate(() => leaveMeeting());
    ok((await p.evaluate(() => __lk.rooms[0].disconnected)) && (await state(p)) === null && !(await roomVisible(p)), 'leaving disconnects, clears the state and closes the room');
    ok(errs.length === 0, 'no uncaught errors' + (errs[0] ? ': ' + errs[0] : ''));
    await ctx.close(); }

  console.log('phone playback');
  { const { p, ctx } = await open();
    await p.evaluate(() => joinMeeting('ph1')); await p.waitForTimeout(500);
    await p.evaluate(() => __lk.rooms[0].emit('pc', { identity: '77', name: 'Sam' })); await p.waitForTimeout(200);
    ok(await p.evaluate(() => [...document.querySelectorAll('#scb-meeting-grid video')].every(v => v.hasAttribute('playsinline'))), 'every tile video is marked playsinline (needed on iPhones)');
    const same = await p.evaluate(() => { const a = document.querySelector('#scb-meeting-grid .scb-meet-tile'); renderMeetingGrid(); return a === document.querySelector('#scb-meeting-grid .scb-meet-tile'); });
    ok(same, 'redrawing the grid keeps existing tiles instead of rebuilding them');
    ok(await p.evaluate(() => __lk.rooms[0].o.adaptiveStream === false), 'LiveKit adaptive streaming is off (tiles are not attached through the SDK)');
    await ctx.close(); }

  console.log('names are text, not HTML');
  { const { p, ctx } = await open();
    await p.evaluate(() => joinMeeting('xss1')); await p.waitForTimeout(400);
    await p.evaluate(() => __lk.rooms[0].emit('pc', { identity: '5', name: '<img src=x onerror=window.__pwn=1>' })); await p.waitForTimeout(200);
    ok(!(await p.evaluate(() => window.__pwn)) && (await p.evaluate(() => document.querySelectorAll('#scb-meeting-grid img').length)) === 0, 'a hostile display name cannot inject HTML');
    await ctx.close(); }

  console.log('room name and limits');
  { const { p, ctx, reqs } = await open();
    await p.evaluate(() => joinMeeting('a b/c?d=e#f')); await p.waitForTimeout(400);
    ok(reqs[0] && /^[A-Za-z0-9_-]{1,64}$/.test(reqs[0].room) && reqs[0].room === 'abcdef', 'odd characters are stripped from the room name');
    await p.evaluate(() => leaveMeeting()); await ctx.close(); }
  { const { p, ctx, reqs } = await open();
    await p.evaluate(() => joinMeeting('x'.repeat(100))); await p.waitForTimeout(400);
    ok(reqs[0] && reqs[0].room.length === 64, 'a long room name is cut to 64 characters');
    await p.evaluate(() => leaveMeeting()); await ctx.close(); }
  { const { p, ctx } = await open();
    await p.evaluate(() => { __lk.preload = 40; });
    await p.evaluate(() => joinMeeting('fullroom')); await p.waitForTimeout(600);
    ok((await state(p)) === null && /Couldn.t join/.test(await toastText(p)) && (await p.evaluate(() => __lk.rooms.every(r => r.disconnected))), 'a full room (41 people) is refused and cleaned up');
    await ctx.close(); }

  console.log('falls back to the mesh when LiveKit fails');
  for (const [label, reply, pre] of [['the token proxy answers 500', { status: 500, body: { status: 'error', message: 'boom' } }], ['the token proxy answers without a token', { status: 200, body: { status: 'error' } }], ['the room refuses the connection', null, 'failConnect']]) {
    const { p, ctx } = await open(reply);
    if (pre) await p.evaluate(k => { __lk[k] = true; }, pre);
    await p.evaluate(() => joinMeeting('fallback1')); await p.waitForTimeout(900);
    const st = await state(p);
    ok(st && st.mode === 'mesh', label + ': the meeting still starts, on the mesh');
    ok(await p.evaluate(() => __lk.rooms.every(r => r.disconnected)), label + ': the failed LiveKit room is disconnected');
    await p.evaluate(() => leaveMeeting());
    ok((await state(p)) === null, label + ': leaving the mesh meeting clears the state');
    await ctx.close();
  }

  console.log('disconnects and quick rejoin');
  { const { p, ctx } = await open();
    await p.evaluate(() => joinMeeting('drop1')); await p.waitForTimeout(400);
    await p.evaluate(() => __lk.rooms[0].emit('dc')); await p.waitForTimeout(200);
    ok((await state(p)) === null && /Meeting ended/.test(await toastText(p)), 'being dropped by the server ends the meeting with a message');
    await p.evaluate(() => joinMeeting('rejoin1')); await p.waitForTimeout(400);
    await p.evaluate(() => joinMeeting('x')); // ignored: already in
    await p.evaluate(() => __lk.rooms[0].emit('dc')); await p.waitForTimeout(200);
    const st = await state(p);
    ok(st && st.mode === 'livekit', 'a late disconnect from the OLD room does not tear down the new meeting');
    await p.evaluate(() => leaveMeeting()); await ctx.close(); }
  { const { p, ctx } = await open();
    await p.evaluate(() => { joinMeeting('dbl'); joinMeeting('dbl'); });
    await p.waitForFunction(() => __lk.rooms.length > 0, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(700); // a busy computer starts the camera late
    ok((await p.evaluate(() => __lk.rooms.length)) === 1, 'a double click starts only one session');
    await p.evaluate(() => leaveMeeting()); await ctx.close(); }

  console.log('without the SDK');
  { const ctx = await b.newContext({ permissions: ['camera', 'microphone'] }); const p = await ctx.newPage();
    await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
    await p.route(/livekit-client/, r => r.abort());
    await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(1500);
    await p.evaluate(() => joinMeeting('nosdk')); await p.waitForTimeout(800);
    const st = await state(p); ok(st && st.mode === 'mesh', 'no SDK: the meeting starts on the mesh');
    ok((await p.evaluate(() => effectiveMaxParticipants())) === 6, 'no SDK: the mesh limit of 6 applies');
    await p.evaluate(() => leaveMeeting()); await ctx.close(); }

  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
