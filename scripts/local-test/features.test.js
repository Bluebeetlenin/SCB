// Direct tests for features that had none: call links, search, note to self, events (and calendar files).
// Run: node scripts/local-test/features.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const { p, ctx, errs } = await openApp(b, { media: true });
  const ev = (f, ...a) => p.evaluate(([f, a]) => (0, eval)('(' + f + ')').apply(null, a), [f.toString(), a]);

  console.log('call links');
  ok(await p.evaluate(() => [callCodeFromHash('#call=ab12-cd'), callCodeFromHash('#call=ab'), callCodeFromHash('#call=<script>'), callCodeFromHash('#x=1'), callCodeFromHash('#call=' + 'a'.repeat(30)), callCodeFromHash('')].join('|')) === 'AB12-CD||||| '.replace(' ', ''), 'only well-formed codes are accepted, in capitals; junk, short, long and empty are refused');
  ok(await p.evaluate(() => meetingLink('ABCD-12').endsWith('/#call=ABCD-12') && !meetingLink('ABCD-12').includes('?')), 'a link keeps the code after the # so it never reaches the server');
  await p.evaluate(() => { history.replaceState(null, '', '/SoCloudyBro.html#call=zz99-aa'); });
  ok(await p.evaluate(() => rememberPendingCall() === true && sessionStorage.getItem('scb_pending_call') === 'ZZ99-AA' && !location.hash), 'opening a link stores the code and clears it from the address bar');
  await p.evaluate(() => offerPendingCall()); await p.waitForTimeout(300);
  ok(await p.evaluate(() => { const m = document.getElementById('join-call-modal'); return !!m && m.classList.contains('visible') && /ZZ99-AA/.test(m.innerText) && !sessionStorage.getItem('scb_pending_call'); }), 'a stored code opens a prompt that names the code, and is used up');
  ok(await p.evaluate(() => { closeModal('join-call-modal'); history.replaceState(null, '', '/SoCloudyBro.html#call=<img src=x>'); return rememberPendingCall() === false; }), 'a hostile code in the address is ignored');
  ok(await p.evaluate(() => { const old = me; window.me = null; sessionStorage.setItem('scb_pending_call', 'ABCD-1'); offerPendingCall(); const t = document.body.innerText.includes('Sign in to join'); window.me = old; sessionStorage.removeItem('scb_pending_call'); return t; }), 'signed out: the link asks the person to sign in first');
  ok(await p.evaluate(async () => { createCallLink(); await new Promise(r => setTimeout(r, 200)); const f = document.getElementById('scb-meeting-code'); return !f || /^[A-Z0-9-]{4,24}$/.test(f.value); }), 'creating a link makes a valid code');

  console.log('search');
  await p.evaluate(() => { currentTab = 'chats'; renderSidebar(); });
  await p.evaluate(() => onSearchInput('pizza')); await p.waitForTimeout(700);
  const res = await p.evaluate(() => { const w = document.getElementById('search-results'); return { shown: w.style.display !== 'none', text: w.innerText }; });
  ok(res.shown && /pizza tonight/i.test(res.text) && /pizza at seven/i.test(res.text), 'finds messages in my chats and groups');
  ok(!/stranger/i.test(res.text), 'a message request from a stranger never appears in search');
  await p.evaluate(() => onSearchInput('<b>please')); await p.waitForTimeout(700);
  ok(await p.evaluate(() => { const w = document.getElementById('search-results'); return w.querySelectorAll('b').length === 0 && /please/.test(w.innerText) && w.innerText.includes('<b>'); }), 'search text is shown as text, not as HTML');
  ok(await p.evaluate(() => { const h = highlightedSnippet('say <img src=x onerror=alert(1)> now', 'img'); const d = document.createElement('div'); d.innerHTML = h; return !d.querySelector('img'); }), 'a highlighted snippet cannot inject an image');
  await p.evaluate(() => onSearchInput('p')); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.getElementById('search-results').style.display === 'none'), 'one letter does not search');
  await p.evaluate(() => onSearchInput('')); await p.waitForTimeout(200);

  console.log('note to self');
  ok(await p.evaluate(() => isSelfKey(dmKey(1111, 1111)) && !isSelfKey(dmKey(1111, 2222))), 'only my own key counts as the note chat');
  await p.evaluate(() => openNoteToSelf()); await p.waitForTimeout(700);
  ok(await p.evaluate(() => { const c = contacts.find(x => x && x.isSelf); return !!c && c.name === 'Note to self' && activeConvo && activeConvo.isSelf; }), 'opens a private note chat with myself');
  await p.evaluate(() => openNoteToSelf());
  ok(await p.evaluate(() => contacts.filter(x => x && x.isSelf).length === 1), 'opening it twice does not create a second one');

  console.log('events and calendar files');
  ok(await p.evaluate(() => { const ics = buildEventIcs('e1', { title: 'Pizza, fun; & more\nline2', start: Date.UTC(2027, 0, 5, 18, 0), place: 'Joe\'s' }); return ics.startsWith('BEGIN:VCALENDAR') && /DTSTART:20270105T180000Z/.test(ics) && /DTEND:20270105T190000Z/.test(ics) && ics.split('\r\n').includes(['SUMMARY:Pizza', ', fun', '; & more', 'nline2'].join(String.fromCharCode(92))) && /\r\nEND:VCALENDAR$/.test(ics) && !/\n\n/.test(ics.replace(/\r\n/g, '\n')); }), 'the calendar file has correct times and escapes commas, semicolons and new lines');
  ok(await p.evaluate(() => { const ics = buildEventIcs('e2', { title: 'x', start: Date.now() + 1e6, place: '' }); return !/LOCATION/.test(ics); }), 'no empty LOCATION line when there is no place');
  await p.evaluate(() => { const c = contacts.find(x => x && x.key === 'grp_one'); openChat(c); }); await p.waitForTimeout(800);
  await p.evaluate(() => openEventModal()); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.getElementById('event-modal').classList.contains('visible')), 'the event dialog opens from a group chat');
  const submit = async (t, w, pl) => { await p.evaluate(([t, w, pl]) => { document.getElementById('event-title').value = t; document.getElementById('event-when').value = w; document.getElementById('event-place').value = pl; }, [t, w, pl]); await p.evaluate(() => submitEvent()); await p.waitForTimeout(300); return p.evaluate(() => document.getElementById('event-error').textContent); };
  ok(/title/i.test(await submit('', '2999-01-01T10:00', '')), 'no title: asks for one');
  ok(/date and time/i.test(await submit('Party', '', '')), 'no date: asks for one');
  ok(/future/i.test(await submit('Party', '2001-01-01T10:00', '')), 'a past date is refused');
  const before = await p.evaluate(() => convoByKey('grp_one').messages.length);
  const e4 = await submit('Pizza night', '2999-01-01T10:00', 'Joe\'s'); await p.waitForTimeout(500);
  const after = await p.evaluate(() => ({ n: convoByKey('grp_one').messages.length, open: document.getElementById('event-modal').classList.contains('visible'), card: /Pizza night/.test(document.body.innerText) }));
  ok(e4 === '' && after.n === before + 1 && !after.open, 'a valid event is added to the group and the dialog closes');
  ok(after.card, 'the event shows as a card in the chat');

  ok(errs.length === 0, 'no uncaught errors' + (errs[0] ? ': ' + errs[0] : ''));
  await ctx.close(); await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
