'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { compareBuilds } = require('./index.cjs');

function registeredStudy() {
  const { winner, counter, kingambitBefore } = require('./fixtures/top20-benchmarks.json');
  const { makeField, signature } = require('./top20/pool.cjs');
  const key = 'metalab/core/kingambit-points/v1';
  const baseline = structuredClone(winner);
  baseline.find(p => p.species === 'Kingambit').evs = kingambitBefore;
  const opponents = makeField(12, key + '/field', new Set([winner, counter].map(signature)));
  return { baseline, candidate: winner, opponents, key, pairs: 42, version: 'v1' };
}
function main() {
  const file = process.argv[2];
  const config = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : registeredStudy();
  const report = compareBuilds(config);
  const out = path.join(__dirname, 'local-results');
  fs.mkdirSync(out, { recursive: true });
  const target = path.join(out, file ? 'custom-comparison.json.gz' : 'kingambit-points-v1.json.gz');
  fs.writeFileSync(target, gzipSync(JSON.stringify(report)));
  const { before, after, changes, delta, interval95, complete } = report;
  console.log(JSON.stringify({ before, after, changes, delta, interval95, complete }, null, 2));
  if (!complete) process.exitCode = 1;
}
if (require.main === module) main();
module.exports = { registeredStudy };
