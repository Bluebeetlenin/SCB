// Waits until the database emulator a rules test just started answers, and stops the test with a clear reason if it never does.
// A busy computer can need more than half a minute. Use: await emulatorUp(emu, PORT);
const http = require('http');
const answers = port => new Promise(res => {
  const r = http.get({ host: '127.0.0.1', port, path: '/.json?ns=demo-up&shallow=true', headers: { Authorization: 'Bearer owner' }, timeout: 5000 }, m => { m.resume(); m.on('end', () => res(true)); m.on('error', () => res(false)); });
  r.on('timeout', () => r.destroy()); r.on('error', () => res(false));
});
module.exports = async (emu, port, seconds = 120) => {
  let gone = null;
  emu.once('error', e => { gone = 'Java did not start: ' + e.message; });
  emu.once('exit', code => { gone = gone || 'the emulator stopped by itself (code ' + code + '); is port ' + port + ' in use?'; });
  for (const end = Date.now() + seconds * 1000; Date.now() < end && !gone;) {
    if (await answers(port) && !gone) return;
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(gone || 'the emulator did not answer within ' + seconds + ' seconds');
};
