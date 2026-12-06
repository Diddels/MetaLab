'use strict';
const { createBattle } = require('./engine.cjs');
const { makePolicy } = require('./policies.cjs');
const { digest } = require('./seeds.cjs');

function simulateGame({ teams, seed, policies, policySeeds, limit = 256 }) {
  return finishGame(createBattle({ teams, seed }), { policies, policySeeds, limit });
}

function finishGame(match, {policies, policySeeds, limit = 256}) {
  const players = {};
  const brought = {};
  for (const id of ['p1', 'p2']) players[id] = makePolicy(policies[id], policySeeds[id]);
  let decisions = 0;
  while (!match.terminalResult()) {
    if (decisions >= limit) throw new Error('Decision limit ' + limit + ' exceeded');
    const actions = {};
    for (const id of ['p1', 'p2']) {
      const view = match.observe(id);
      actions[id] = players[id](view, match.legalActions(id));
      if (view.request.teamPreview) brought[id] = actions[id].slice(5);
    }
    match.step(actions);
    decisions++;
  }
  return { ...match.terminalResult(), decisions, brought, snapshot: match.serialize(),
    events: { p1: match.observe('p1').events, p2: match.observe('p2').events } };
}

function play(a, b, key, swap, style, version = 'v1') {
  const seed = 'gen5,' + digest(key + '/mechanics').slice(0, 16);
  const aID = swap ? 'p2' : 'p1', bID = swap ? 'p1' : 'p2';
  // Keep the registered serialization order of the team configuration for v1 trace hashes.
  const teams = swap ? { p1: b, p2: a } : { p1: a, p2: b };
  const pilot = style + '-' + version;
  const game = simulateGame({ teams, seed, policies: { p1: pilot, p2: pilot },
    policySeeds: { [aID]: key + '/A', [bID]: key + '/B' } });
  return { outcome: game.winner === null ? 'D' : game.winner === aID ? 'W' : 'L', turns: game.turns,
    brought: [game.brought[aID], game.brought[bID]],
    trace: digest(JSON.stringify([game.snapshot, game.events[aID], game.events[bID]])) };
}

function runJob({ a, b, key, pairs, styleOffset = 0, version = 'v1' }) {
  if (!Number.isSafeInteger(pairs) || pairs < 1) throw new Error('Expected a positive number of seed pairs');
  const games = [];
  for (let i = 0; i < pairs; i++) {
    const gameKey = key + '/' + i, style = (i + styleOffset) % 2 ? 'pressure' : 'control';
    for (const swap of [false, true]) {
      const info = { key: gameKey, swap, style };
      try {
        games.push({ ...info, ...play(a, b, gameKey, swap, style, version) });
      } catch (error) {
        games.push({ ...info, error: error.message });
      }
    }
  }
  return games;
}
module.exports = { simulateGame, finishGame, play, runJob };
