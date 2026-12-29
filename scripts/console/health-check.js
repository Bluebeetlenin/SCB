// Paste into the browser console on the live site while logged in. Read-only: it only looks.
(async () => {
  const rows = [];
  const add = (status, name, detail = '') => rows.push({ status, name, detail });
  const step = async (name, fn) => { try { await fn(); } catch (e) { add('FAIL', name, (e && e.message) || String(e)); } };
  if (typeof me === 'undefined' || !me) { console.log('Log in first, then paste this again.'); return; }
  const FLAGS = ['private_secrets', 'private_parent_email', 'private_devices', 'private_passkeys', 'convo_index'];

  await step('Signed in with a real account', async () => {
    const cu = firebase.auth().currentUser;
    if (cu && !cu.isAnonymous) add('PASS', 'Signed in with a real account', '#' + me.number);
    else add('FAIL', 'Signed in with a real account', 'only an anonymous session. Log out and back in.');
  });
  await step('Database connected', async () => {
    const ok = (await firebase.database().ref('.info/connected').once('value')).val();
    add(ok ? 'PASS' : 'FAIL', 'Database connected');
  });
  FLAGS.forEach(f => add('INFO', 'Flag ' + f, isFeatureEnabled(f, false) ? 'ON' : 'off'));

  await step('Chats load', async () => {
    const convos = await getConvos();
    add(convos.length >= 0 ? 'PASS' : 'FAIL', 'Chats load', convos.length + ' chats');
    if (isFeatureEnabled('convo_index', false)) {
      const foreign = convos.filter(c => !_convoRoster(c).includes(String(me.number)));
      if (_convoIndexActive) add(foreign.length === 0 ? 'PASS' : 'FAIL', 'Only your own chats are loaded', foreign.length + ' chats from other people in memory');
      else add('WARN', 'Only your own chats are loaded', 'not yet: your chat list is still being built. Reload and run this again.');
    }
  });
  await step('Accounts list', async () => {
    const users = await getUsers();
    const others = users.filter(u => Number(u.number) !== Number(me.number));
    const count = f => others.filter(u => u[f] !== undefined && u[f] !== null && u[f] !== '' && !(typeof u[f] === 'object' && !Object.keys(u[f]).length)).length;
    const report = (label, field, flag) => {
      const n = count(field);
      add(n === 0 ? 'PASS' : (isFeatureEnabled(flag, false) ? 'WARN' : 'INFO'), 'Other people\'s ' + label + ' still on the shared list', n + (n && isFeatureEnabled(flag, false) ? ' (moves as each person signs in, or run the owner button)' : ''));
    };
    report('2FA secrets', 'totpSecret', 'private_secrets');
    report('parent emails', 'parentEmail', 'private_parent_email');
    report('device lists', 'devices', 'private_devices');
    report('passkeys', 'passkeys', 'private_passkeys');
    report('face data', 'faceDescriptor', 'private_secrets');
  });
  const base = MINT_TOKEN_ENDPOINT.replace(/mint-token$/, '');
  const hit = async (name, path, opts, expect) => step(name, async () => {
    const r = await fetch(base + path, opts);
    add(expect.includes(r.status) ? 'PASS' : 'FAIL', name, 'HTTP ' + r.status);
  });
  const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  await hit('Worker: passkey challenge', 'passkey-challenge', {}, [200]);
  await hit('Worker: age-block check', 'blacklist-check', post({ deviceId: 'dev_healthcheck01' }), [200]);
  await hit('Worker: mass-report check', 'mass-report-check', post({ reportedNumber: 999999999 }), [200]);
  await hit('Worker: passkey options', 'passkey-options', post({ number: 999999999 }), [200]);
  await hit('Worker: parent routes refuse a fake token', 'parent/pending', post({ idToken: 'x' }), [401]);
  await hit('Worker: GIF search', 'giphy?endpoint=trending&limit=1', {}, [200]);

  const icon = { PASS: '✅', FAIL: '❌', WARN: '⚠️', INFO: '•' };
  console.log('\n=== SoCloudyBro check ===');
  rows.forEach(r => console.log(icon[r.status] + ' ' + r.name + (r.detail ? ' — ' + r.detail : '')));
  const bad = rows.filter(r => r.status === 'FAIL').length, warn = rows.filter(r => r.status === 'WARN').length;
  console.log('\n' + (bad ? '❌ ' + bad + ' thing(s) failed — send me this output.' : '✅ Nothing failed.') + (warn ? ' ⚠️ ' + warn + ' to look at.' : ''));
})();
