// Writes a copy of the project with no history and no internal notes, for a public repository.
// Run: node scripts/make-public-copy.js <empty folder>
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
// Left out: the team's notes, plans, briefs and assistant settings.
const PRIVATE = [/^\.claude\//, /^[A-Z0-9_]+\.md$/, /^\.github\/ISSUE_TEMPLATE\//];
const KEEP = ['THIRD_PARTY_NOTICES.md'];
const isPrivate = f => !KEEP.includes(f) && PRIVATE.some(r => r.test(f));
function copy(out) {
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error('the folder is not empty: ' + out);
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(f => f && !isPrivate(f));
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.copyFileSync(path.join(root, f), path.join(out, f)); }
  return files;
}
module.exports = { copy, isPrivate };
if (require.main === module) {
  if (!process.argv[2]) { console.error('usage: node scripts/make-public-copy.js <empty folder>'); process.exit(1); }
  console.log('copied ' + copy(path.resolve(process.argv[2])).length + ' files');
}
