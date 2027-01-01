// The memory that stops a full check from being repeated: it may only ever speak for exactly the same files.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const make = require('../check-memory');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'scb-memory-'));
const origin = path.join(top, 'origin'), repo = path.join(top, 'repo');
const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const commit = (dir, text) => { fs.writeFileSync(path.join(dir, 'a.txt'), text); git(dir, 'add', '.'); git(dir, 'commit', '-qm', text); };
try {
  fs.mkdirSync(origin); git(origin, 'init', '-q', '-b', 'scb/main'); commit(origin, 'one');
  git(top, 'clone', '-q', origin, repo); git(repo, 'switch', '-qc', 'work');
  const m = make(repo), good = [{ name: 'x', ok: true }, { name: 'y', ok: true }], mixed = [{ name: 'x', ok: true }, { name: 'y', ok: false }];
  const t1 = m.tree();
  ok(t1 && m.read(t1) === null, 'nothing is remembered before a run');
  m.write(t1, mixed, null);
  ok(!m.read(t1).complete && m.read(t1).passed.x && !m.read(t1).passed.y, 'a failed run is not complete and keeps only what passed');
  ok(m.write(t1, good, m.read(t1)).join() === 'y' && m.read(t1).complete, 'a test that passes only on the later try is named');
  ok(m.write(t1, good, m.read(t1)).join() === 'y', 'and it stays named');
  ok(git(repo, 'status', '--porcelain') === '', 'the memory is not in the repo');
  fs.writeFileSync(path.join(repo, 'new.txt'), 'x');
  ok(m.tree() === '', 'a new file that is not committed means no memory');
  fs.unlinkSync(path.join(repo, 'new.txt')); fs.writeFileSync(path.join(repo, 'a.txt'), 'edited');
  ok(m.tree() === '', 'an edit that is not committed means no memory');
  commit(repo, 'two');
  ok(m.tree() !== t1 && m.read(m.tree()) === null, 'other files: nothing is remembered');
  const file = path.join(repo, '.git', 'scb-full-check.json'), change = f => { const d = JSON.parse(fs.readFileSync(file, 'utf8')); f(d[t1]); fs.writeFileSync(file, JSON.stringify(d)); };
  change(r => { r.at -= 25 * 3600 * 1000; });
  ok(m.read(t1) === null, 'a result older than a day no longer counts');
  m.write(t1, good, null); change(r => { r.node = 'v1'; });
  ok(m.read(t1) === null, 'a result from another Node version does not count');
  fs.writeFileSync(file, '{broken');
  ok(m.read(t1) === null, 'a damaged memory counts as none');
  ok(m.behind() === '', 'a branch that holds all of scb/main may run');
  commit(origin, 'three');
  ok(/1 commit/.test(m.behind()), 'new work on scb/main stops the final check');
  git(repo, 'remote', 'set-url', 'origin', path.join(top, 'gone'));
  ok(/could not fetch/.test(m.behind()), 'no connection stops it too, with the reason');
} finally { fs.rmSync(top, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
