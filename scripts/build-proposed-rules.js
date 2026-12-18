// Writes the reviewed, emulator-tested rule files. NOT published anywhere.
// Publishing needs the owner's explicit "do it" (see DATABASE_RULES_PLAN.md).
//   DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json = the rules published today (DATABASE_RULES_LIVE_2026-12-18.json) plus ONLY the lockdown switch. THIS is the one to publish.
//   DATABASE_RULES_NOW.json      = 'hardened': today's rules + every fix that needs no app migration (publish first)
//   DATABASE_RULES_PROPOSED.json = 'strict': the final staged rules (needs convo_index and the private_* flags first)
const fs=require('fs'), path=require('path');
const {buildRules}=require('./local-test/rules-lib');
for(const [mode,file] of [['live','DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json'],['hardened','DATABASE_RULES_NOW.json'],['strict','DATABASE_RULES_PROPOSED.json']]){
  fs.writeFileSync(path.join(__dirname,'..',file),JSON.stringify(buildRules(mode),null,2)+'\n');
  console.log('wrote '+file);
}
