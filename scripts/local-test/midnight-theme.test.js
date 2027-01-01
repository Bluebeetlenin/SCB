// Midnight is the dark theme with its own look: choosing it, keeping it, and leaving it.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  let bad = 0; const ok = (name, v) => { if (!v) bad++; console.log((v ? 'PASS ' : 'FAIL ') + name); };
  const look = () => p.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), on: document.documentElement.classList.contains('look-midnight'), saved: localStorage.getItem('cc_theme'), shell: getComputedStyle(document.getElementById('shell')).backgroundImage }));
  await p.evaluate(() => document.getElementById('theme-midnight-btn').click());
  let l = await look();
  ok('the button turns Midnight on over the dark theme', l.on && l.theme === 'dark' && l.saved === 'midnight');
  ok('the grainy fade is painted', l.shell.includes('radial-gradient'));
  await p.evaluate(() => initTheme()); l = await look();
  ok('it comes back at the next start', l.on && l.theme === 'dark');
  await p.evaluate(() => toggleTheme()); l = await look();
  ok('the quick toggle goes to light and drops Midnight', !l.on && l.theme === 'light');
  ok('no errors', !errs.length); if (errs.length) console.log(errs);
  await b.close(); process.exit(bad ? 1 : 0);
})();
