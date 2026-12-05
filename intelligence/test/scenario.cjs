'use strict';
const { teams } = require('../teams.cjs');
const { createBattle } = require('../engine.cjs');
const seed = 'gen5,0000000000000001';
function scenario(first, second, roster = teams(), battleSeed = seed) {
  const match = createBattle({ teams: roster, seed: battleSeed });
  match.step({ p1: 'team ' + first, p2: 'team ' + second });
  return match;
}
function turn(match, p1, p2, side = 'p1') {
  const start = match.observe(side).events.length;
  match.step({ p1, p2 });
  return match.observe(side).events.slice(start);
}
module.exports = { scenario, turn, seed, teams };
