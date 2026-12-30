// Windows: Oracle's "java" on PATH is a launcher that leaves the real process running after a
// test stops it, holding the emulator's port. A JDK from Adoptium goes first when there is one.
const fs = require('fs'), path = require('path');
if (process.platform === 'win32') {
  const base = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Eclipse Adoptium');
  const jdk = fs.existsSync(base) && fs.readdirSync(base).filter(d => d.startsWith('jdk-')).sort().pop();
  if (jdk) { const key = Object.keys(process.env).find(k => k.toUpperCase() === 'PATH') || 'PATH'; process.env[key] = path.join(base, jdk, 'bin') + ';' + process.env[key]; }
}
