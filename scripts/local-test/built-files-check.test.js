// The deploy compares the live site with the built files, not the repo's.
// Run: node scripts/local-test/built-files-check.test.js
const {execFileSync}=require('child_process'), path=require('path');
const py=`
import json, sys, tempfile, hashlib
sys.path.insert(0, "scripts")
import csp_check as c
real = c.VERCEL_JSON
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
    json.dump({"buildCommand": "for f in js/*.js; do echo '//built' >> $f; done"}, f)
before = open("js/consent.js", "rb").read()
c.VERCEL_JSON = f.name
built = c.built_stamps()
src = dict(c.assets())
assert built["/js/consent.js"] != src["/js/consent.js"], "a built file has its own stamp"
assert open("js/consent.js", "rb").read() == before, "the repo's files are left alone"
with open(f.name, "w") as g:
    json.dump({}, g)
assert c.built_stamps() == {}, "no build, nothing to change"
`;
try{ execFileSync('python3',['-c',py],{cwd:path.join(__dirname,'../..'),stdio:'pipe'}); console.log('  PASS built files are compared as built'); }
catch(e){ console.log('  FAIL '+String(e.stderr||e.message).slice(-400)); process.exit(1); }
