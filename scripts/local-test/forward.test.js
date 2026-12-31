// Forwarding: every kind of message arrives whole, and what can't be passed on is refused out loud.
// Run: node scripts/local-test/forward.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, d) => { console.log((c ? '  PASS ' : '  FAIL ') + m + (c || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const r = await p.evaluate(async () => {
    const toasts = []; window.showToast = (t, d) => toasts.push(t + ' | ' + (d || ''));
    const dm = await getOrMakeConvo('dm_1111_2222', [1111, 2222]), grp = contacts.find(c => c.key === 'grp_one');
    const file = { name: 'a.pdf', type: 'application/pdf', size: 3, url: 'https://res.cloudinary.com/x/1', fk: 'k', fiv: 'i' }, when = Date.now() + 864e5;
    const base = id => ({ id, from: 2222, time: Date.now(), seen: [] }), seal = v => sealForChat(dm, v);
    const src = {
      text: { ...base('text'), ctext: await seal('hello') },
      gif: { ...base('gif'), cgif: await seal('https://media.example/1.gif') },
      file: { ...base('file'), cfile: await seal(JSON.stringify(file)) },
      poll: { ...base('poll'), cpoll: { cq: await seal('Lunch?'), options: [{ ctext: await seal('Yes'), votes: [2222] }, { ctext: await seal('No'), votes: [] }], creator: 2222 } },
      event: { ...base('event'), cevt: await seal(JSON.stringify({ title: 'Party', start: when, place: 'Home' })) },
      broken: { ...base('broken'), ctext: { ct: 'AAAA', iv: 'AAAAAAAAAAAAAAAA' } },
      game: { ...base('game'), game: { type: 'ttt', board: [] } },
      once: { ...base('once'), selfDestruct: true, ctext: await seal('secret once') },
    };
    dm.messages.push(...Object.values(src)); await decryptConvoMessages(dm);
    const g = () => convosCache.find(c => c.key === 'grp_one'), out = {};
    const send = async (...names) => { const before = new Set(g().messages.map(m => m.id)); toasts.length = 0; forwardMsgs = names.map(n => src[n]); await forwardToTarget(grp);
      const added = g().messages.filter(m => !before.has(m.id)); added.forEach(m => { delete _decCache[m.id]; }); await decryptConvoMessages(g()); return { added, toast: toasts.join(' / ') }; };
    const one = x => x.added[0];
    let x = await send('text'); out.text = msgText(one(x)); x = await send('gif'); out.gif = msgGifUrl(one(x));
    x = await send('file'); out.file = JSON.stringify(msgFileData(one(x))) === JSON.stringify(file);
    x = await send('poll'); const q = msgPollData(one(x)); out.poll = q && [q.question, q.creator, ...q.options.map(o => o.text + o.votes.length)].join();
    x = await send('event'); const e = msgEventData(one(x)); out.event = e && e.title + e.place + (e.start === when);
    for (const n of ['broken', 'game', 'once']) { x = await send(n); out[n] = { n: x.added.length, toast: x.toast }; }
    x = await send('file', 'broken', 'text'); out.mixed = { kinds: x.added.map(m => m.cfile ? 'file' : 'text').join(), toast: x.toast, order: x.added.every((m, i, a) => !i || m.time > a[i - 1].time) };
    g().pendingApproval = [1111]; x = await send('text'); out.held = one(x).quarantined === true; g().pendingApproval = [];
    const was = window.isRestricted; window.isRestricted = k => k === 'noGroups'; x = await send('text'); out.limit = x.added.length; window.isRestricted = was;
    me.blocked = [2222]; const n = dm.messages.length; forwardMsgs = [src.text]; await forwardToTarget({ key: dm.key, type: 'user', number: 2222, name: 'x' }); out.blocked = convoByKey(dm.key).messages.length - n; me.blocked = [];
    return out;
  });
  ok(r.text === 'hello' && r.gif === 'https://media.example/1.gif', 'text and GIFs arrive', r);
  ok(r.file, 'a file arrives as a file'); ok(r.poll === 'Lunch?,1111,Yes0,No0', 'a poll arrives as a new poll with no votes', r.poll); ok(r.event === 'PartyHometrue', 'an event arrives as an event', r.event);
  for (const n of ['broken', 'game', 'once']) ok(r[n].n === 0 && /can't be forwarded/.test(r[n].toast), n + ': nothing is sent and the person is told', r[n]);
  ok(r.mixed.kinds === 'file,text' && /1 .*couldn't be forwarded/.test(r.mixed.toast) && r.mixed.order, 'several at once: the rest go, in order, and it says one was left out', r.mixed);
  ok(r.held, 'a new member waiting for approval stays on hold'); ok(r.limit === 0 && r.blocked === 0, 'account limits and blocks count for forwarding too', r);
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); process.exit(failed ? 1 : 0);
})();
