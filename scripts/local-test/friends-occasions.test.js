// Friends (requests, accept, birthday banners for friends only), meeting names,
// holiday looks and animated emoji.
const { chromium } = require('playwright');
const { openApp } = require('./app-helper');
let failed = 0;
const ok = (name, cond, extra) => { console.log((cond ? '  PASS ' : '  FAIL ') + name + (cond || extra === undefined ? '' : ' -> ' + JSON.stringify(extra))); if (!cond) failed++; };

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const today = new Date(), md = String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  const { p, errs } = await openApp(b, { seed: { 'users/2222': { number: 2222, name: 'Bob Builder', bday: md }, 'users/3333': { number: 3333, name: 'Carol', bday: md }, 'friend_requests/1111/3333': 1 }, media: true });

  console.log('friends');
  ok('friends is on', await p.evaluate(() => friendsState() === 'on'), await p.evaluate(() => friendsState()));
  ok('no birthday banner for a contact who is not a friend', await p.evaluate(() => { localStorage.removeItem('cc_birthday_seen'); dismissBirthdayBanner(); checkBirthdaysToday(); return !document.getElementById('birthday-banner'); }));
  ok('incoming request is listed', await p.evaluate(() => { openFriends(); return !!document.querySelector('#friends-list .friend-row[data-number="3333"]'); }));
  await p.evaluate(() => acceptFriendRequest(3333)); await p.waitForTimeout(300);
  ok('accepting makes both sides friends and clears the request', await p.evaluate(() => __fake.get('friends/1111/3333') && __fake.get('friends/3333/1111') && !__fake.get('friend_requests/1111/3333')));
  ok('birthday banner for a friend', await p.evaluate(() => { localStorage.removeItem('cc_birthday_seen'); dismissBirthdayBanner(); checkBirthdaysToday(); const x = document.getElementById('birthday-banner'); return !!x && x.textContent.includes('Carol'); }));
  await p.evaluate(() => { closeModal('friends-modal'); openUserProfile(2222); }); await p.waitForTimeout(300);
  ok('profile offers Add friend', await p.evaluate(() => /Add friend/.test(document.getElementById('user-profile-friend-btn').textContent)));
  await p.click('#user-profile-friend-btn'); await p.waitForTimeout(300);
  ok('sending writes only a request', await p.evaluate(() => !!__fake.get('friend_requests/2222/1111') && !__fake.get('friends/1111/2222')));
  ok('profile shows the request as sent', await p.evaluate(() => /Cancel/.test(document.getElementById('user-profile-friend-btn').textContent)));
  await p.evaluate(() => removeFriend(3333)); await p.waitForTimeout(200);
  ok('removing clears both sides', await p.evaluate(() => !__fake.get('friends/1111/3333') && !__fake.get('friends/3333/1111')));
  await p.evaluate(() => closeModal('user-profile-modal'));

  console.log('meeting names');
  await p.evaluate(() => { openMeetingsPanel(); document.getElementById('scb-meeting-name').value = '  Friday <b>plan</b>  '; startNewMeeting(); });
  await p.waitForTimeout(2500);
  const name = await p.evaluate(() => { const l = document.getElementById('scb-meeting-name-label'); return { text: l.textContent, markup: l.children.length }; });
  ok('name is shown in the meeting as plain text', name.text === 'Friday <b>plan</b>' && name.markup === 0, name);
  await p.evaluate(() => leaveMeeting());

  console.log('holiday looks');
  const at = (y, m, d) => p.evaluate(([y, m, d]) => { const o = scbApplyOccasion(new Date(y, m - 1, d, 12)); return o && o.id; }, [y, m, d]);
  for (const [y, m, d, id] of [[2026,12,25,'christmas'],[2026,11,26,'thanks'],[2026,10,31,'halloween'],[2027,1,1,'newyear'],[2027,3,17,'stpatrick'],[2027,7,4,'usa'],[2027,8,15,'india'],[2027,7,14,'france'],[2027,4,27,'safreedom'],[2027,12,16,'bahrain'],[2027,10,29,'diwali'],[2027,3,11,'eidfitr'],[2027,2,6,'lunarny']]) {
    const got = await at(y, m, d); ok(`${y}-${m}-${d} is ${id}`, got === id, got);
  }
  ok('an ordinary day has no look', await at(2027, 3, 3) === null && await p.evaluate(() => !document.querySelector('.occ-art,.occ-flag') && !document.documentElement.classList.contains('occ')));
  await at(2026, 12, 25);
  ok('logo gets holiday art', await p.evaluate(() => !!document.querySelector('#sb-titlebar .occ-art')));
  await at(2027, 7, 14);
  const flag = await p.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map(e => e.id); return { marks: document.querySelectorAll('svg.scb-mark').length, filled: document.querySelectorAll('svg.scb-mark .occ-flag').length, art: document.querySelectorAll('.occ-art').length, twice: ids.filter((v, i) => ids.indexOf(v) !== i) }; });
  ok('a national day fills every logo with the flag, once', flag.marks >= 3 && flag.filled === flag.marks && !flag.art && !flag.twice.length, flag);
  await at(2027, 3, 3);
  ok('the next ordinary day restores the logo', await p.evaluate(() => !document.querySelector('.occ-flag') && document.querySelector('#scb-logo-grad stop').getAttribute('stop-color') === '#6aa8e8'));
  await at(2026, 12, 25);
  ok('switch turns it off', await p.evaluate(() => { toggleOccasions(false); const none = scbApplyOccasion(new Date(2026, 11, 25)); toggleOccasions(true); return none === null; }));
  const contrast = await p.evaluate(() => SCB_OCCASIONS.map(o => {
    document.documentElement.classList.add('occ', 'occ-' + o.id);
    const hex = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    document.documentElement.classList.remove('occ', 'occ-' + o.id);
    const l = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return [o.id, 1.05 / (.2126 * l[0] + .7152 * l[1] + .0722 * l[2] + .05)];
  }).filter(x => x[1] < 4.5));
  ok('white text stays readable on every holiday accent', !contrast.length, contrast);

  console.log('animated emoji');
  await p.evaluate(() => openChat(contacts.find(c => c.key === 'dm_1111_2222'))); await p.waitForTimeout(600);
  await p.fill('#msg-input', 'party 🎉 <img src=x> ❤️'); await p.evaluate(() => sendMsg()); await p.waitForTimeout(800);
  const fx = await p.evaluate(() => { const last = [...document.querySelectorAll('#messages-wrap .bubble')].pop(); return { moving: last.querySelectorAll('.fx-emoji').length, text: last.textContent, img: !!last.querySelector('img') }; });
  ok('known emoji move and typed markup stays text', fx.moving === 2 && !fx.img && fx.text.includes('<img src=x>'), fx);
  ok('switch stops them without losing text', await p.evaluate(() => { toggleEmojiMotion(false); const last = [...document.querySelectorAll('#messages-wrap .bubble')].pop(); const r = !last.querySelector('.fx-emoji') && last.textContent.includes('🎉'); toggleEmojiMotion(true); return r; }));

  // The fake backend's child_added hands the mesh signal listener a bare snapshot with no ref.
  const real = errs.filter(e => !/reading 'remove'[\s\S]*family-meetings/.test(e));
  ok('no script errors', !real.length, real);
  await b.close();
  console.log(failed ? failed + ' FAILED' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
