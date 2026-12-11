// Writes DATABASE_RULES_PROPOSED.json: the reviewed, emulator-tested rules (strict mode).
// NOT published anywhere. Publishing needs the owner's explicit "do it" (see DATABASE_RULES_PLAN.md).
const fs=require('fs'), path=require('path');
const rules=require('./local-test/rules-lib').buildRules('strict');
fs.writeFileSync(path.join(__dirname,'../DATABASE_RULES_PROPOSED.json'),JSON.stringify(rules,null,2)+'\n');
console.log('wrote DATABASE_RULES_PROPOSED.json');
