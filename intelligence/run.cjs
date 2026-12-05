'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { FORMAT } = require('./engine.cjs');
const { teams } = require('./teams.cjs');
const { simulateGame } = require('./battle-runner.cjs');
const { pins } = require('./dependencies.cjs');
const hash = data => createHash('sha256').update(data).digest('hex');
const policies = ['random-legal-v1', 'attack-first-v1'];
const maxDecisions = 256;

function gameSpec(index, swap) {
  const key = 'metalab/p0/v1/' + index;
  return { index, swap, seed: 'gen5,' + hash(key + '/mechanics').slice(0, 16),
    policies: { p1: policies[Number(swap)], p2: policies[Number(!swap)] },
    policySeeds: { p1: key + '/p1', p2: key + '/p2' } };
}
function play(spec, limit = maxDecisions) {
  const game = simulateGame({ ...spec, teams: teams(), limit });
  const events = [game.events.p1, game.events.p2];
  return { winner: game.winner, turns: game.turns, decisions: game.decisions,
    trace: hash(JSON.stringify([game.snapshot, events])) };
}

function batch() {
  const games = [];
  const totals = { scheduled: 16, completed: 0, failed: 0, draws: 0, p1Wins: 0, p2Wins: 0,
    reproduced: 0, reproductionFailures: 0 };
  for (let i = 0; i < totals.scheduled / 2; i++) {
    for (const swap of [false, true]) {
      const row = gameSpec(i, swap);
      games.push(row);
      try {
        Object.assign(row, play(row));
        totals.completed++;
        if (row.winner === null) totals.draws++;
        else totals[row.winner + 'Wins']++;
      } catch (e) {
        totals.failed++;
        row.error = e.message;
        continue;
      }
      try {
        const repeat = play(row);
        if (Object.entries(repeat).some(([k, v]) => v !== row[k])) throw new Error('Repeat diverged');
        totals.reproduced++;
      } catch (e) {
        totals.reproductionFailures++;
        row.reproductionError = e.message;
      }
    }
  }
  return { format: FORMAT, engine: pins.showdown.revision, rosters: hash(JSON.stringify(teams())),
    maxDecisions, totals, games };
}
if (require.main === module) {
  const result = batch();
  const out = path.join(__dirname, 'local-results');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'synthetic-smoke.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(result.totals);
  for (const row of result.games.filter(row => row.error || row.reproductionError)) {
    console.error(row.index, row.swap, row.error || row.reproductionError);
  }
  if (result.totals.failed || result.totals.reproductionFailures) process.exitCode = 1;
  if (process.argv.includes('--verify')) {
    require('node:assert/strict').deepEqual(result, require('./fixtures/smoke-v1.json'));
  }
}
module.exports = { gameSpec, play, batch };
