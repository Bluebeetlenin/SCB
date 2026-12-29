// Shared by the extra gauntlet layers. Each layer prints PASS, WARN or FAIL lines and exits 1 on a FAIL.
const { openApp } = require('../local-test/app-helper');
let failed = 0;
exports.openApp = openApp;
exports.ok = (good, name, detail) => { console.log((good ? 'PASS ' : 'FAIL ') + name + (good || !detail ? '' : '  ' + String(detail).slice(0, 250))); if (!good) failed++; };
exports.warn = (name, detail) => console.log('WARN ' + name + (detail ? '  ' + String(detail).slice(0, 250) : ''));
exports.done = () => { console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0); };
exports.crash = e => { console.log('FAIL the layer itself stopped  ' + e.message.split('\n')[0]); process.exit(1); };
exports.openChat = async (p, key) => { await p.evaluate(k => { // a 1:1 chat is opened from the contact, as the app does it
  const other = k.startsWith('dm_') && k.slice(3).split('_').map(Number).find(n => n !== me.number);
  return openChat((other && contacts.find(c => c.number === other)) || convoByKey(k)); }, key); await p.waitForTimeout(500); };
exports.chatText = p => p.evaluate(() => document.getElementById('messages-wrap').innerText);
