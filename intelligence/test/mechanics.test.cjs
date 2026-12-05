'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { verifiedRoot } = require('../dependencies.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const { validateTeam } = require('../engine.cjs');
const { scenario, turn, teams } = require('./scenario.cjs');

function ordered(log, ...patterns) {
  let index = -1;
  for (const pattern of patterns) {
    index = log.findIndex((line, i) => i > index && pattern.test(line));
    assert.notEqual(index, -1, pattern + '\n' + log.join('\n'));
  }
}

test('official December M-D patch values and new set legality', () => {
  const moves = Dex.mod('champions').moves;
  const rockSlide = moves.get('Rock Slide');
  assert.equal(rockSlide.accuracy, 95);
  assert.deepEqual(rockSlide.secondaries.map(s => [s.chance, s.volatileStatus]), [[20, 'flinch']]);
  for (const name of ['Screech', 'Steel Wing', 'Metal Sound', 'Frost Breath']) assert.equal(moves.get(name).accuracy, 100);
  const roster = teams().p2;
  roster[4].item = 'Heatranite';
  roster[5].moves[3] = 'Psych Up';
  assert.deepEqual(validateTeam(roster), []);
});

test('Mega Charizard Y changes sand to sun before its spread attack', () => {
  const b = scenario('1234', '1234');
  assert.match(b.observe('p1').events.join('\n'), /-weather\|Sandstorm/);
  const log = turn(b, 'move 1 mega, move 4', 'move 4, move 3');
  ordered(log, /-mega\|p1a: Charizard/, /-weather\|SunnyDay.*Drought/, /move\|p1a: Charizard\|Heat Wave/,
    /-damage\|p2b: Pelipper/);
  assert.ok(log.some(s => s.includes('-activate|p2a: Tyranitar|move: Protect')));
  assert.ok(!log.some(s => s.startsWith('|-damage|p2a: Tyranitar')));
  assert.ok(!b.legalActions('p1').some(action => action.includes(' mega')));
});

test('spread Earthquake triggers Focus Sash and respects Protect', () => {
  const b = scenario('2134', '3465');
  const log = turn(b, 'move 1, move 4', 'move 1 1, move 4', 'p2');
  ordered(log, /move\|p1a: Garchomp\|Earthquake/, /-enditem\|p2a: Gengar\|Focus Sash/,
    /-damage\|p2a: Gengar\|1\/137/);
  assert.ok(log.some(line => line.includes('p2b: Metagross|move: Protect')));
  assert.ok(!log.some(s => s.includes('-damage|p2b: Metagross')));
});

test('simultaneous spread KOs require two different replacements and hide unexecuted moves', () => {
  const roster = teams();
  roster.p2[4].item = '';
  roster.p2[2] = { ...roster.p2[2], item: '', nature: 'Quiet', evs: { spa: 32, spd: 32, hp: 2 } };
  const b = scenario('2134', '5341', roster);
  const before = b.serialize();
  const log = turn(b, 'move 1, move 2 1', 'move 2 2, move 1 2');
  assert.ok(log.some(s => s.startsWith('|-immune|p1b: Charizard')));
  assert.equal(log.filter(s => s.startsWith('|faint|p2')).length, 2, log.join('\n'));
  assert.ok(!log.some(s => s.startsWith('|move|p2')));
  const other = require('../engine.cjs').restore(before);
  turn(other, 'move 1, move 2 1', 'move 1 1, move 2 1');
  assert.deepEqual(other.observe('p1'), b.observe('p1'));
  assert.deepEqual(b.observe('p2').request.forceSwitch, [true, true]);
  assert.deepEqual(b.legalActions('p1'), []);
  assert.deepEqual(b.legalActions('p2').sort(), ['switch 3, switch 4', 'switch 4, switch 3']);
  turn(b, null, 'switch 4, switch 3');
  assert.ok(b.observe('p2').request.active);
});

test('one reserve after a double KO can replace either slot, then the empty slot must pass', () => {
  const roster = teams();
  roster.p2[2] = { ...roster.p2[2], item: '', nature: 'Quiet', evs: { spa: 32, spd: 32, hp: 2 } };
  roster.p2[4].item = '';
  roster.p2[0] = { species: 'Houndoom', moves: ['Flamethrower', 'Protect'], evs: { spa: 32, spe: 32, hp: 2 },
    nature: 'Modest', ability: 'Flash Fire' };
  const b = scenario('2134', '5314', roster);
  turn(b, 'move 1, move 4', 'move 2 2, move 4');
  turn(b, null, 'switch 3, pass');
  turn(b, 'move 1, move 4', 'move 1 1, move 2 1');
  assert.deepEqual(b.legalActions('p2').sort(), ['pass, switch 4', 'switch 4, pass']);
  const fork = require('../engine.cjs').restore(b.serialize());
  turn(b, null, 'pass, switch 4');
  turn(fork, null, 'switch 4, pass');
  assert.ok(b.legalActions('p2').every(a => a.startsWith('pass, move ')));
  assert.ok(fork.legalActions('p2').every(a => a.endsWith(', pass')));
});

test('Tailwind changes same-turn order and Trick Room reverses it on the next turn', () => {
  const roster = teams();
  roster.p2[0] = roster.p1[5];
  roster.p2[0] = { ...roster.p2[0], item: '' };
  const b = scenario('2541', '3124', roster);
  const first = turn(b, 'move 2 2, move 1', 'move 3 1, move 1');
  ordered(first, /-sidestart.*Tailwind/, /move\|p1a: Garchomp/, /move\|p2a: Gengar/,
    /-fieldstart\|move: Trick Room/);
  const second = turn(b, 'move 2 2, move 4', 'move 3 1, move 4');
  ordered(second, /move\|p2a: Gengar/, /-immune\|p1a: Garchomp/, /move\|p1a: Garchomp/);
});

test('Grassy Surge gives Grassy Glide priority over faster Gengar', () => {
  const b = scenario('4531', '3412');
  assert.match(b.observe('p1').events.join('\n'), /-fieldstart\|move: Grassy Terrain/);
  const log = turn(b, 'move 2 1, move 4', 'move 1 1, move 4');
  ordered(log, /move\|p1a: Rillaboom\|Grassy Glide/, /move\|p2a: Gengar\|Shadow Ball/);
});

test('White Herb clears Close Combat drops and Unburden overtakes Choice Scarf Gengar', () => {
  const roster = teams();
  roster.p2[2].item = 'Choice Scarf';
  const b = scenario('3614', '3421', roster);
  const first = turn(b, 'move 1 2, move 4', 'move 1 2, move 2 2');
  ordered(first, /move\|p2a: Gengar\|Shadow Ball/, /move\|p1a: Sneasler\|Close Combat/,
    /-unboost\|p1a: Sneasler\|def\|1/, /-unboost\|p1a: Sneasler\|spd\|1/,
    /-enditem\|p1a: Sneasler\|White Herb/, /-clearnegativeboost\|p1a: Sneasler/);
  const second = turn(b, 'move 2 1, move 4', 'move 1 2, move 2 2');
  ordered(second, /move\|p1a: Sneasler\|Poison Jab/, /move\|p2a: Gengar\|Shadow Ball/);
});
