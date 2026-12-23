// Admin roles: which tabs each kind of admin sees, and that a role button and Save store it.
// Run: node scripts/local-test/admin-roles.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const tabs = access => p.evaluate(access => { me = { number: 1111, name: 'Alice', adminAccess: access };
    return ['overview', 'users', 'groups', 'reports', 'spam', 'sla', 'feedback', 'code', 'errors', 'diagnostics', 'testing', 'ownertools'].filter(canSeeAdminTab).join(' '); }, access);
  const role = id => p.evaluate(id => ADMIN_ROLES.find(r => r.id === id).perms, id);

  ok(await tabs({ v: 2, permissions: await role('tester') }) === 'feedback errors diagnostics testing', 'a tester sees feedback and the testing tabs only');
  ok(await tabs({ v: 2, permissions: await role('coder') }) === 'feedback errors diagnostics testing', 'a coder has no Code push tab by default');
  ok(await tabs({ v: 2, permissions: await role('moderator') }) === 'overview users groups reports spam sla', 'a moderator does not see the testing tabs');
  ok(await tabs({ v: 2, permissions: ['users_view', 'reports_view'] }) === 'users reports', 'Spam and SLA have their own permissions');
  ok(await tabs({ v: 2, permissions: ['test_calls'] }) === 'testing', 'one test area opens the Testing tab only');
  const areas = perms => p.evaluate(perms => { me = { number: 1111, adminAccess: { v: 2, permissions: perms } }; return _myTestGroups().map(g => g.area).join(' '); }, perms);
  ok(await areas(['testing_view', 'test_calls', 'test_games']) === 'calls games', 'a tester sees only their areas');
  ok((await areas(['testing_view'])).split(' ').length === await p.evaluate(() => SCB_TEST_CHECKLIST.length), 'no area ticked shows every area');
  ok(await p.evaluate(() => new Set(SCB_TEST_CHECKLIST.map(g => g.area)).size === SCB_TEST_CHECKLIST.length && SCB_TEST_CHECKLIST.every(g => g.area && g.items.length)), 'every area has its own id and checks');
  ok(await tabs({ permissions: ['users_view'] }) === 'users spam errors diagnostics testing', 'access saved before the change keeps its three tabs');
  ok(await tabs({ v: 2, permissions: ['testing_view'], expiresAt: 1 }) === '', 'expired access sees nothing');
  ok(await tabs(null) === '', 'a normal account sees nothing');
  ok(await p.evaluate(() => ADMIN_ROLES.every(r => !r.perms.includes('code_update') && !r.perms.includes('users_delete') && r.perms.every(x => FEEDBACK_PERMS.some(q => q.id === x)) && !r.perms.includes('groups_delete'))), 'no role can delete accounts or push code, and every role uses real permissions');

  console.log('editor');
  const until = Date.now() + 5 * 86400000;
  await p.evaluate(until => { me = { number: ADMIN_NUMBER, name: 'Owner' };
    const btn = document.createElement('button'); btn.dataset.number = '2222'; btn.dataset.expires = String(until); document.body.appendChild(btn);
    openPermissionEditor(2222, 'Bob', ['users_delete'], ''); }, until);
  await p.click('#perm-roles [data-role=tester]');
  ok(await p.evaluate(() => document.getElementById('perm-role-tag').value) === 'Tester', 'the Tester button fills the role tag');
  ok(await p.evaluate(() => !document.querySelector('input[data-perm=users_delete]').checked), 'a role button replaces the ticked boxes');
  await p.click('#perm-editor-body button:has-text("Save Access")'); await p.waitForTimeout(600);
  const saved = await p.evaluate(async () => (await fbdb.ref('users/2222/adminAccess').get()).val());
  ok(saved && saved.v === 2 && saved.can && saved.can.testing_view === true && Object.keys(saved.can).length === saved.permissions.length && saved.roleTag === 'Tester' && saved.permissions.length === await p.evaluate(() => 4 + SCB_TEST_CHECKLIST.length), 'Save stores the role with every test area');
  await p.evaluate(() => openPermissionEditor(2222, 'Bob', [], ''));
  const ticked = () => p.evaluate(() => [...document.querySelectorAll('[data-permgroup]')].find(g => /Test areas/.test(g.textContent)).querySelectorAll('input:checked').length);
  await p.click('[data-allgroup][aria-label*="Test areas"]');
  ok(await ticked() > 10, 'All ticks the whole group');
  await p.click('[data-allgroup][aria-label*="Test areas"]');
  ok(await ticked() === 0, 'All again clears it');
  ok(saved && saved.expiresAt === until, 'Save keeps the existing expiry');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await p.evaluate(() => { document.querySelectorAll('.overlay.visible').forEach(o => closeModal(o.id)); openPermissionEditor(2222, 'Bob', ['testing_view'], 'Tester'); });
  await p.waitForTimeout(400);
  await p.screenshot({ path: (process.argv[2] || '/tmp') + '/roles.png' });
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
  await p.screenshot({ path: (process.argv[2] || '/tmp') + '/roles-phone.png' });
  await b.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
