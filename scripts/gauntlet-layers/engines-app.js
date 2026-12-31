// Signed-in screens in Firefox and WebKit (Safari's engine). engines.js covers the signed-out page.
// Setup: see scripts/local-test/README.md "Other browsers", then set SCB_PW_BROWSERS to that folder.
const playwright = require('playwright'); const L = require('./lib');
(async () => {
  let ran = 0;
  for (const name of ['firefox', 'webkit']) {
    let b; try { b = await playwright[name].launch(); } catch (e) { console.log('NOT VERIFIED ' + name + ': ' + e.message.split('\n')[0]); continue; }
    ran++;
    const { p, errs } = await L.openApp(b, { viewport: { width: 390, height: 844 } });
    await L.openChat(p, 'dm_1111_2222'); await p.fill('#msg-input', 'hello from ' + name); await p.evaluate(() => sendMsg()); await p.waitForTimeout(800);
    L.ok((await L.chatText(p)).includes('hello from ' + name), name + ': a message sends and shows');
    await L.openChat(p, 'grp_one'); await p.evaluate(() => showSettings()); await p.waitForTimeout(500);
    L.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': no sideways scroll');
    L.ok(!errs.length, name + ': no script errors', errs[0]);
    await b.close();
  }
  // One engine passing says nothing about the other: with no failures, a missing one is "not verified".
  if (!ran) process.exit(3);
  if (ran < 2) process.on('exit', code => { if (!code) process.exitCode = 3; });
  L.done();
})().catch(L.crash);
