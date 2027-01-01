// Remembers which tests passed on exactly which files, so a long check is not run twice for nothing.
// Kept in the git folder (shared by every worktree), never in the repo. Only for a tree with nothing uncommitted.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const DAY = 24 * 3600 * 1000;

module.exports = root => {
  const git = (...a) => { const r = spawnSync('git', a, { cwd: root, encoding: 'utf8', timeout: 60000 }); return { ok: r.status === 0, out: (r.stdout || '').trim() }; };
  const common = git('rev-parse', '--git-common-dir');
  const file = common.ok ? path.join(path.resolve(root, common.out), 'scb-full-check.json') : '';
  const all = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { return {}; } };
  const fresh = r => r && r.node === process.version && Date.now() - r.at < DAY && r.at <= Date.now();
  return {
    // The id of the files as committed, or '' if anything is uncommitted.
    tree() {
      const s = git('status', '--porcelain'), t = git('rev-parse', 'HEAD^{tree}');
      return file && s.ok && !s.out && t.ok ? t.out : '';
    },
    read(tree) { const r = all()[tree]; return fresh(r) ? r : null; },
    // `earlier`: the run that --failed continues. Its age is kept, so its results still expire a day after they were made.
    // Returns the names that failed before and pass now: those are unsteady, and every later report says so.
    write(tree, results, earlier) {
      const kept = Object.fromEntries(Object.entries(all()).filter(([, r]) => fresh(r)));
      const passed = {};
      for (const r of results) if (r.ok) passed[r.name] = 1;
      const unsteady = earlier ? [...new Set([...earlier.unsteady, ...earlier.failed.filter(n => passed[n])])] : [];
      kept[tree] = { at: earlier ? earlier.at : Date.now(), node: process.version, count: results.length, complete: results.every(r => r.ok), passed, failed: results.filter(r => !r.ok).map(r => r.name), unsteady };
      try { fs.writeFileSync(file, JSON.stringify(kept)); } catch (e) { console.log('Could not save the result: ' + e.message); }
      return unsteady;
    },
    ago(r) { const m = Math.round((Date.now() - r.at) / 60000); return m < 60 ? m + ' min ago' : (m / 60).toFixed(1) + ' h ago'; },
    // Why a run now would be out of date, or ''.
    behind() {
      if (!git('fetch', '-q', 'origin', 'scb/main').ok) return 'could not fetch scb/main, so it is unknown whether this branch is up to date.';
      const n = git('rev-list', '--count', 'HEAD..origin/scb/main');
      if (!n.ok) return 'could not compare with scb/main.';
      return n.out === '0' ? '' : 'scb/main has ' + n.out + ' commit(s) this branch lacks. Merge origin/scb/main first.';
    },
  };
};
