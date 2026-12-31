// Gauntlet guards: things that "work" but are wrong. Offline, no browser.
//   1. a change people can notice has a What's New line
//   2. a repeating timer is listed here, with why it may run that often
//   3. a new outside call has a time limit
//   4. a new saved flag can be removed again (no one gets stuck)
//   5. a new live database listener is switched off somewhere
//   6. nothing a person sends uses enc(), whose key is in this public code (sealForChat does it)
// 2-5 are ratchets: what exists today is recorded in guards-baseline.json and only new
// cases fail. After checking a new one: node scripts/local-test/guards.test.js --update
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '../..'), baseFile = path.join(__dirname, 'guards-baseline.json');
let failed = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function walk(d) { return fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : e.name.endsWith('.js') ? [d + '/' + e.name] : []); }
const files = walk('js').sort().map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]);
// The text of a call, from its opening bracket to the matching one.
function call(s, i) { let d = 0; for (let j = i; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && !--d) return s.slice(i, j + 1); } return s.slice(i); }
const count = fn => { const out = {}; for (const [f, s] of files) { const n = fn(s); if (n) out[f] = n; } return out; };

const all = files.map(x => x[1]).join('\n');
const keys = re => new Set([...all.matchAll(re)].map(m => m[2]));
const removed = keys(/localStorage\.removeItem\(\s*(['"])([\w.:-]+)\1\s*\)/g);
const now = {
  timers: count(s => (s.match(/\bsetInterval\(/g) || []).length),
  callsWithoutTimeLimit: count(s => [...s.matchAll(/\bfetch(?=\()/g)].filter(m => !/signal/.test(call(s, m.index + 5))).length),
  listenersNeverOff: count(s => /\.off\(/.test(s) ? 0 : (s.match(/\.on\(\s*['"](value|child_\w+)['"]/g) || []).length),
  flagsNeverRemoved: [...keys(/(?:localStorage\.setItem|saveLocal)\(\s*(['"])([\w.:-]+)\1\s*,/g)].filter(k => !removed.has(k)).sort()
};

if (process.argv.includes('--update')) { fs.writeFileSync(baseFile, JSON.stringify(now, null, 1) + '\n'); console.log('baseline written'); process.exit(0); }
const was = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
const more = k => Object.keys(now[k]).filter(f => now[k][f] > (was[k][f] || 0));
const say = (list, good, bad) => ok(!list.length, list.length ? bad + ': ' + list.join(', ') : good);
say(more('timers'), 'no new repeating timer', 'new setInterval, check how often and with the tab hidden');
say(more('callsWithoutTimeLimit'), 'no new call without a time limit', 'new fetch without a signal (AbortSignal.timeout)');
say(more('listenersNeverOff'), 'no new listener left on', 'new listener in a file that never calls .off()');
say(now.flagsNeverRemoved.filter(k => !was.flagsNeverRemoved.includes(k)), 'no new flag that cannot be undone', 'saved but never removed');

// Names on accounts still use enc(); everything else has to go through sealForChat().
const weak = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith('.js')) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
  if (/^\s*\/\//.test(l) || /[\\/](admin|core)[\\/]/.test(f)) return;
  if (/(^|[^\w$.])enc\(/.test(l.replace(/\/\/.*$/, '').replace(/\bname: ?enc\(/g, ''))) weak.push(path.relative(root, f) + ':' + (i + 1));
}); } })(path.join(root, 'js'));
say(weak, 'nothing is sent with the public key', 'enc() outside a name, use sealForChat(chat, value)');

// What's New. Admin screens and version stamps are not things people notice.
let base = '';
try { base = git('merge-base', 'origin/scb/main', 'HEAD').trim(); } catch (e) {}
if (!base) ok(!process.env.CI, "What's New: NOT CHECKED, no scb/main to compare with");
else {
  const strip = t => t.replace(/\?v=[0-9a-f]+/g, '').replace(/'sha256-[^']+'/g, '');
  const old = f => { try { return git('show', base + ':' + f); } catch (e) { return ''; } };
  const cur = f => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { return ''; } };
  const seen = git('diff', '--name-only', base).split('\n').filter(f => (/^(js|css)\//.test(f) && !f.startsWith('js/admin/')) || f === 'SoCloudyBro.html')
    .filter(f => strip(old(f)) !== strip(cur(f)));
  const list = t => (t.match(/const CHANGELOG=\[[\s\S]*?\n\];/) || [''])[0];
  const added = list(old('js/ui/enhancements.js')) !== list(cur('js/ui/enhancements.js'));
  const skip = /\[no-changelog\]/.test(git('log', base + '..HEAD', '--format=%B'));
  ok(!seen.length || added || skip, !seen.length || added || skip ? "What's New is up to date" : "add a What's New line (or [no-changelog] in a commit if nobody can notice): " + seen.join(', '));
}
console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
