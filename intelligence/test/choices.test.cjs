'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { verifiedRoot } = require('../dependencies.cjs');
const { Battle, Teams } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const { FORMAT } = require('../engine.cjs');
const { teams, seed, scenario } = require('./scenario.cjs');

test('enumeration matches the upstream choice parser over the full canonical input grid for two leads', () => {
  const match = scenario('1256', '1234');
  const roster = teams();
  const raw = new Battle({ formatid: FORMAT, seed,
    p1: { name: 'p1', team: Teams.pack(roster.p1) }, p2: { name: 'p2', team: Teams.pack(roster.p2) } });
  raw.choose('p1', 'team 1256');
  raw.choose('p2', 'team 1234');
  const side = raw.p1;
  const tokens = ['pass', 'switch 1', 'switch 2', 'switch 3', 'switch 4'];
  for (const move of [1, 2, 3, 4]) {
    for (const target of ['', ' -2', ' -1', ' 1', ' 2']) {
      for (const mega of ['', ' mega']) tokens.push('move ' + move + target + mega);
    }
  }
  const accepted = [];
  for (const left of tokens) {
    for (const right of tokens) {
      side.clearChoice();
      const command = left + ', ' + right;
      if (side.choose(command) && side.isChoiceDone()) accepted.push(command);
    }
  }
  assert.deepEqual(match.legalActions('p1').sort(), accepted.sort());
});
