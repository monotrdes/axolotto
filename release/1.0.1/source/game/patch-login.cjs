'use strict';
// Apply only to the source text of AxoLogin or the production campaign asset.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const oldPattern = 'axo_fb=(?:post(?:0[1-9]|1[012])|st0(?:0[1-9]|1[0-4])h1|ep0(?:0[1-79]|10|14)v4|ep0(?:08|1[123])v3)';
const currentPattern = oldPattern.replace('1[012]', '1[0-6]');
module.exports = function patchLogin(js) {
  assert.equal(typeof js,'string','Expected UTF-8 campaign JS');
  const unchanged = js.split(oldPattern).length - 1, updated = js.split(currentPattern).length - 1;
  assert.equal(unchanged+updated,1,'Consent filter not found exactly once');
  return js.replace(oldPattern,currentPattern);
};
if (require.main===module) {
  const [input,output]=process.argv.slice(2);
  assert(input && output && input!==output,'Usage: node patch-login.cjs existing.js candidate.js');
  fs.writeFileSync(output,module.exports(fs.readFileSync(input,'utf8')),{flag:'wx'});
}
