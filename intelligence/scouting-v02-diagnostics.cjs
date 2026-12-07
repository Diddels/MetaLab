'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { restore } = require('./engine.cjs');
const { makePolicy } = require('./policies.cjs');
const { BASELINE, makeBoardAwareness } = require('./board-awareness.cjs');
const { position } = require('./scouting-fixtures.cjs');
const { finishGame } = require('./battle-runner.cjs');

function investigate(spec) {
  const { match, a, b } = position(spec);
  const baseline = makePolicy(BASELINE, spec.seedKey + '/tested');
  const candidate = makeBoardAwareness(spec.seedKey + '/tested', spec.features);
  const enemy = makePolicy(spec.opponent, spec.seedKey + '/opponent');
  for (let n = 0; n < 192 && !match.terminalResult(); n++) {
    const view = match.observe(a);
    const actions = match.legalActions(a);
    const reference = baseline(view, actions);
    const experiment = candidate(view, actions);
    const enemyActions = match.legalActions(b);
    const reply = enemy(match.observe(b), enemyActions);
    if (reference === experiment) {
      match.step({ [a]: reference, [b]: reply });
      continue;
    }
    const start = match.serialize();
    const board = view.events.filter(line => /^\|(?:switch|faint|turn|-damage)\|/.test(line)).slice(-14);
    const passive = enemyActions.find(action => action === 'move 4, move 4');
    const result = [];
    for (const response of new Set(passive ? [reply, passive] : [reply])) {
      for (const action of [reference, experiment]) {
        const replay = restore(start);
        replay.step({ [a]: action, [b]: response });
        const events = replay.observe(a).events.slice(view.events.length);
        const finished = finishGame(replay, {
          policies: { [a]: BASELINE, [b]: spec.opponent },
          policySeeds: { [a]: spec.seedKey + '/branch/tested', [b]: spec.seedKey + '/branch/opponent' },
        });
        result.push({ action, response, events, win: finished.winner === a, terminal: finished.winner });
      }
    }
    return { spec, turn: view.turn, board, reference, experiment, reply, result };
  }
  throw Error('Expected first differing action');
}

if (require.main === module) {
  const [input, output] = process.argv.slice(2);
  const data = JSON.parse(fs.readFileSync(path.resolve(input)));
  const cases = data.rows.filter(row => row.baseline.outcome === 'W' && row.candidate.outcome === 'L' &&
    ['TGT-01', 'ROLE-01'].includes(row.spec.id));
  const result = cases.map(row => investigate(row.spec));
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(result.map(row => ({
    id: row.spec.id, seed: row.spec.seedKey, turn: row.turn, reference: row.reference, experiment: row.experiment,
    results: row.result.map(({ response, win, events }) => ({ response, win, events: events.filter(line => /^\|(?:move|faint)\|/.test(line)) }))
  }))));
}

module.exports = { investigate };
