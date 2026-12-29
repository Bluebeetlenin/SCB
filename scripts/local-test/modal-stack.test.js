// Background prompts never open on top of a dialog the user already has open:
// the account-recovery prompt (2.5 s after launch) and "what's new" wait until nothing is open.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const vis = id => p.evaluate(id => document.getElementById(id).classList.contains('visible'), id);
  t('whenNoModalOpen exists', await p.evaluate(() => typeof whenNoModalOpen === 'function'), '');
  // 1. the user opens a dialog; the recovery prompt fires while it is open
  await p.evaluate(() => { localStorage.removeItem('cc_secq_prompted_1111'); _secqPromptQueued = false; promptSecurityQuestionsOnce(); openModal('tos-modal'); });
  await p.waitForTimeout(3800);
  t('recovery prompt does not stack on an open dialog', !(await vis('secq-setup-modal')), 'both dialogs are open');
  t('the dialog the user opened is still there', await vis('tos-modal'), 'it was closed');
  t('only one dialog in the z-stack', await p.evaluate(() => _modalZStack.length) === 1, '');
  // 2. when the user closes it, the prompt comes through
  await p.evaluate(() => closeModal('tos-modal')); await p.waitForTimeout(2600);
  t('recovery prompt appears once the screen is free', await vis('secq-setup-modal'), 'never appeared');
  t('and is remembered as shown', await p.evaluate(() => localStorage.getItem('cc_secq_prompted_1111')) === '1', '');
  // 3. helper gives up quietly and runs once
  const r = await p.evaluate(async () => { let n = 0; openModal('tos-modal'); whenNoModalOpen(() => n++, { tries: 2, gap: 50 }); await new Promise(r => setTimeout(r, 400)); const gaveUp = n === 0; closeModal('tos-modal'); closeModal('secq-setup-modal'); whenNoModalOpen(() => n++); whenNoModalOpen(() => n++); return { gaveUp, n }; });
  t('helper gives up while busy, runs when free', r.gaveUp && r.n === 2, JSON.stringify(r));
  // 4. Escape closes a dialog even with the cursor in one of its text fields, but not the chat box
  await p.evaluate(() => { openSecurityQuestionsSetup(); document.getElementById('secq-a1').focus(); }); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  t('Escape closes a dialog while typing in it', !(await vis('secq-setup-modal')), 'still open');
  await p.evaluate(() => { const c = contacts.find(x => x.number === 2222); if (c) openChat(c); }); await p.waitForTimeout(600);
  const hasBox = await p.evaluate(() => { const c = document.getElementById('msg-input'); if (!c) return false; openModal('tos-modal'); c.focus(); return document.activeElement === c; });
  if (hasBox) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); t('Escape in the chat box does not close a dialog', await vis('tos-modal'), 'dialog closed'); await p.evaluate(() => closeModal('tos-modal')); }
  else t('chat box found for the Escape check', false, 'no chat input in the page');
  t('no script errors', errs.length === 0, errs.join(' | '));
  await b.close(); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
