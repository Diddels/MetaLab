'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const { validateTeam } = require('../engine.cjs');
const { makeField, signature, digest } = require('./pool.cjs');
const { runJob } = require('./battle.cjs');
const { teamID, record } = require('./search.cjs');

const out = path.join(__dirname, '../local-results');
const source = fs.readFileSync(path.join(out, 'top20-ledger.json.gz'));
const raw = zlib.gunzipSync(source);
const fingerprint = digest(raw);
assert.equal(fingerprint, fs.readFileSync(path.join(__dirname,'ledger.sha256'),'utf8').trim());
const league = JSON.parse(raw);
const [winner, runnerUp] = league.finalists;
const current = league.archive[winner.id], original = league.archive[winner.original];
const added = current.filter(s => !original.some(p => p.species === s.species));
const removed = original.filter(s => !current.some(p => p.species === s.species));
assert.deepEqual(added.map(s=>s.species), ['Primarina']);
assert.deepEqual(removed.map(s=>s.species), ['Heatran']);

// Align slots across all four cells so a change in registration order cannot confound the comparison.
const variants = {};
for (const [member, oldMember] of [['heatran', true], ['primarina', false]]) {
  for (const [build, oldBuild] of [['original', true], ['tuned', false]]) {
    variants[member+'-'+build] = current.map(s => {
      if (s.species === 'Primarina') return oldMember ? removed[0] : s;
      return oldBuild ? original.find(p=>p.species === s.species) : s;
    });
  }
}
for (const t of Object.values(variants)) assert.deepEqual(validateTeam(t),[]);
assert.deepEqual(variants['primarina-tuned'],current);
const byName = t => t.slice().sort((a,b)=>a.species.localeCompare(b.species));
assert.deepEqual(byName(variants['heatran-original']), byName(original));
const prefix = 'metalab/top20/controlled-comparison/v1';
const excluded = new Set([...Object.values(league.archive), ...Object.values(variants)].map(signature));
const opponents = makeField(12, prefix+'/field', excluded);
const series = [];
function simulate(label, team, opponent, key, pairs) {
  const games = runJob({a:team,b:opponent,key,pairs});
  const result = record(games);
  if (result.failed) throw Error(JSON.stringify(games.filter(g=>g.error)));
  series.push({label, a:teamID(team), b:teamID(opponent), key, pairs, games});
}
const summary = {};
for (const [label,team] of Object.entries(variants)) {
  opponents.forEach((opponent,i)=>simulate(label, team, opponent, prefix+'/comparison/'+i, 42));
  const rows = series.filter(s=>s.label === label);
  summary[label] = { ...record(rows.flatMap(r=>r.games)), byOpponent:rows.map(r=>record(r.games)) };
  console.log(label,summary[label].W,summary[label].L,summary[label].D);
}
simulate('head-to-head',current,league.archive[runnerUp.id],prefix+'/head-to-head',60);
summary['head-to-head'] = record(series.at(-1).games);
const archive = Object.fromEntries([...Object.values(variants), ...opponents, league.archive[runnerUp.id]].map(t=>[teamID(t),t]));
const result = { prefix, engine:league.engine, format:league.format, primaryLedger:fingerprint,
  variants:Object.fromEntries(Object.entries(variants).map(([k,t])=>[k,teamID(t)])),
  opponents:opponents.map(teamID), archive, summary, series };
fs.writeFileSync(path.join(out,'top20-comparison.json.gz'),zlib.gzipSync(JSON.stringify(result)));
console.log('Head-to-head from Team '+winner.line,summary['head-to-head']);
