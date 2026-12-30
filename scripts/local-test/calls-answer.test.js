// Quick calls: a wrong device clock must not stop the ring, and answering a call
// the caller has just cancelled must not bring it back.
const { chromium } = require('playwright');
const { openApp } = require('./app-helper');
let failed = 0;
const ok = (name, cond, extra) => { console.log((cond ? '  PASS ' : '  FAIL ') + name + (cond || extra === undefined ? '' : ' -> ' + JSON.stringify(extra))); if (!cond) failed++; };

(async () => {
  const b = await chromium.launch();
  const { p, errs } = await openApp(b);
  const KEY = 'calls/1111_2222';
  const ringing = () => p.evaluate(() => getComputedStyle(document.getElementById('incoming-call-modal')).display !== 'none' && document.getElementById('incoming-call-modal').classList.contains('visible'));
  // The receiver's clock runs 90 seconds ahead of the server's.
  const ring = async (age) => {
    await p.evaluate(k => fbdb.ref(k).remove(), KEY); await p.waitForTimeout(300);
    await p.evaluate(([k, age]) => fbdb.ref(k).set({ from: 2222, to: 1111, fromName: 'Bob', time: Date.now() - 90000 - age, status: 'ringing' }), [KEY, age]);
    await p.waitForTimeout(400);
  };
  await p.evaluate(() => { window.__started = 0; window.__realBegin = _beginDmCallSession; window._beginDmCallSession = async () => { window.__started++; }; window.startCallRingtone = () => {}; });
  await p.evaluate(() => { stopWatchingIncomingCalls(); _callClockRef = null; return fbdb.ref('.info/serverTimeOffset').set(-90000); });
  await p.evaluate(() => watchIncomingCalls()); await p.waitForTimeout(300);

  await ring(120000);
  ok('an old call does not ring', !(await ringing()));
  await ring(0);
  ok('a fresh call rings although the device clock is 90 s ahead', await ringing());

  await p.evaluate(async k => { cleanupIncomingWatcher(); closeModal('incoming-call-modal'); await fbdb.ref(k).remove(); }, KEY); await p.waitForTimeout(400);
  await p.evaluate(k => fbdb.ref(k).set({ from: 2222, to: 1111, fromName: 'Bob', time: Date.now() - 90000, status: 'ringing' }), KEY); await p.waitForTimeout(400);
  ok('a second call after a cancelled one rings too', await ringing());

  // Caller cancels; the tap on Accept lands before the app hears about it.
  const gone = await p.evaluate(async k => { cleanupIncomingWatcher(); await fbdb.ref(k).remove(); await acceptIncomingCall(); return { rec: (await fbdb.ref(k).once('value')).val(), started: window.__started }; }, KEY);
  ok('accepting a cancelled call does not recreate it', gone.rec === null, gone.rec);
  ok('and no call session starts', gone.started === 0, gone.started);

  await ring(0);
  const no = await p.evaluate(async k => { cleanupIncomingWatcher(); await fbdb.ref(k).remove(); declineIncomingCall(); await new Promise(r => setTimeout(r, 100)); return (await fbdb.ref(k).once('value')).val(); }, KEY);
  ok('declining a cancelled call does not recreate it', no === null, no);

  await ring(0);
  const yes = await p.evaluate(async k => { await acceptIncomingCall(); return { rec: (await fbdb.ref(k).once('value')).val(), started: window.__started }; }, KEY);
  ok('a call still ringing is answered', yes.rec && yes.rec.status === 'active' && yes.started === 1, yes);

  // No connection: the server has not answered yet, so the person is told why nothing happens.
  const said = await p.evaluate(async () => { let t = ''; window.showToast = a => { t = a; }; const real = _answerRingingCall; let go; _answerRingingCall = () => new Promise(r => { go = r; }); _incomingCallPairKey = '1111_2222'; _incomingCallFrom = 2222; _incomingCallFromName = 'Bob'; const done = acceptIncomingCall(); await new Promise(r => setTimeout(r, 1900)); const seen = t; go(true); await done; _answerRingingCall = real; return seen; });
  ok('answering with no connection says it is connecting', said === 'Connecting…', said);

  // Leaving a voice chat or hanging up must not stop later calls from ringing.
  await p.evaluate(async k => { cleanupIncomingWatcher(); closeModal('incoming-call-modal'); await fbdb.ref(k).remove(); voiceChannelActive = { path: 'voice/grp_one_voice', label: 'Voice', sessionStart: Date.now() }; leaveVoiceChannel(); }, KEY);
  await ring(0);
  ok('a call still rings after leaving a voice chat', await ringing());

  // The same listener tells video call cards which calls are still going.
  const live = await p.evaluate(async () => { await fbdb.ref('calls/live_abc/dev1').set(true); await new Promise(r => setTimeout(r, 300)); return _liveHere.abc === true; });
  ok('and video calls started afterwards are still seen as running', live);

  // A join the database refuses must not leave the microphone on with no way to leave.
  const refused = await p.evaluate(async () => {
    let stopped = false;
    const stream = { getTracks: () => [{ stop: () => { stopped = true; } }], getAudioTracks: () => [] };
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => stream } });
    __fake.denyWrite.push(/^\/voice\//);
    const joined = await _startVoiceSession('voice/grp_one_voice', 'Voice');
    __fake.denyWrite.pop();
    return { joined, stopped, active: !!voiceChannelActive };
  });
  ok('a refused voice join switches the microphone off', !refused.joined && refused.stopped && !refused.active, refused);

  // A refused join during a direct call says why once, not then blames the device.
  const said2 = await p.evaluate(async () => {
    const seen = []; const real = showToast; window.showToast = a => seen.push(a); window.addEventListener('unhandledrejection', e => seen.push('rej ' + e.reason));
    __fake.denyWrite.push(/^\/voice\//);
    await __realBegin(dmKey(1111, 2222), 2222, 'Bob', '1111_2222');
    __fake.denyWrite.pop(); window.showToast = real; return seen;
  });
  ok('a refused direct call shows one message, the true one', String(said2) === "Couldn't join", said2);

  ok('no page errors', !errs.length, errs);
  await b.close();
  process.exit(failed ? 1 : 0);
})();
