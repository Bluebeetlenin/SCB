// Server invites: "max uses" counts approved joins, and what a join request or a role
// holds is shown as text in the group panel, never as markup.
// Run: node scripts/local-test/group-invites.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };

(async () => {
  const b = await chromium.launch();
  const seed = { 'conversations/srv1': { key: 'srv1', type: 'group', isServer: true, name: 'Club', inviteCode: 'ABC234', inviteIssuedAt: Date.now(), inviteMaxUses: 1, inviteUsed: 0,
    admins: [1111], participants: [1111], members: [1111], memberSet: { 1111: true },
    roles: [{ id: 'r1', name: 'Helper', icon: '<i id="from-role">x</i>', priority: '<i id="from-priority">5</i>' }],
    joinRequests: [{ number: 2222, name: 'Bob', time: 1 }, { number: '<i id="from-request">9</i>', name: 'odd', time: 2 }] } };
  const { p, ctx, errs } = await openApp(b, { seed });
  await p.evaluate(async () => {
    await getConvos();
    window.addMemberToGroupKey = async () => true;   // key exchange is covered elsewhere
    activeConvo = { key: 'srv1', type: 'group', name: 'Club' };
    openGroupPanel();
  });
  const injected = () => p.evaluate(() => ['from-role', 'from-priority', 'from-request'].filter(id => document.getElementById(id)));
  ok((await injected()).length === 0, 'role and join request values are not turned into elements: ' + (await injected()).join(', '));
  ok((await p.evaluate(() => document.querySelectorAll('#gp-join-requests-list [data-number]').length)) === 2, 'only the request with a real number gets Approve and Deny');

  await p.evaluate(() => approveJoinRequest(2222)); await p.waitForTimeout(900);
  const saved = await p.evaluate(() => ({ used: __fake.get('conversations/srv1/inviteUsed'), idx: __fake.get('invite_codes/ABC234/used') }));
  ok(saved.used === 1, 'approving a join request counts one use: ' + saved.used);
  ok(saved.idx === 1, 'the invite index has the new count: ' + saved.idx);

  const extra = await p.evaluate(async () => { const c = getActiveConvoObj(); c.joinRequests = [{ number: 4444, name: 'Dee', time: 3 }]; await approveJoinRequest(4444); return { in: c.participants.includes(4444), used: c.inviteUsed }; });
  ok(!extra.in && extra.used === 1, 'a waiting request is not approved past the limit: ' + JSON.stringify(extra));

  const msg = await p.evaluate(async () => {
    me.number = 3333; openJoinServer(); document.getElementById('join-server-code').value = 'ABC234';
    await submitJoinServer(); return document.getElementById('join-server-error').textContent;
  });
  ok(/maximum number of uses/.test(msg), 'a used-up code is refused: ' + msg);
  ok(errs.length === 0, 'no uncaught errors' + (errs[0] ? ': ' + errs[0] : ''));
  await ctx.close(); await b.close();
  console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
