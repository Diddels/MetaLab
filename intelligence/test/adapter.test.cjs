'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createBattle, validateTeam, restore, FORMAT } = require('../engine.cjs');
const { makePolicy } = require('../policies.cjs');
const { gameSpec, play } = require('../run.cjs');
const { scenario, teams, seed } = require('./scenario.cjs');
test('strict M-D format, seed, Champions budget and set validation', () => {
  const roster = teams();
  const original = structuredClone(roster);
  assert.deepEqual(validateTeam(roster.p1), []);
  assert.deepEqual(roster, original);
  for (const change of [s => s.evs.atk = 33, s => s.evs.hp = 3, s => s.evs.hp = -1,
    s => s.evs.hp = 1.5, s => s.evs.speed = 2, s => s.ivs = { atk: 0 },
    s => s.item = 'nonexistent', s => s.moves[0] = 'Spore', s => s.item = 'Soft Sand']) {
    const sets = teams().p1;
    change(sets[0]);
    assert.ok(validateTeam(sets).length);
    assert.throws(() => createBattle({ teams: { ...roster, p1: sets }, seed }));
  }
  assert.throws(() => createBattle({ teams: roster, seed: undefined }), /seed/);
  for (const format of ['gen9doublesou', FORMAT + 'bo3']) {
    assert.throws(() => createBattle({ teams: roster, seed, format }), /individual/);
  }
  assert.throws(() => restore('{"version":0}'), /snapshot/);
});

test('preview and active observations hide opponent allocations, bench choice and exact HP', () => {
  const roster = teams();
  const changed = teams();
  changed.p2[0].evs = { hp: 1, atk: 32, spe: 32 };
  const b = createBattle({ teams: roster, seed });
  const alternate = createBattle({ teams: changed, seed });
  assert.deepEqual(b.observe('p1'), alternate.observe('p1'));
  assert.notDeepEqual(b.observe('p2'), alternate.observe('p2'));
  assert.equal(new Set(b.legalActions('p1')).size, 360);
  assert.equal(b.observe('p1').sheets.p2.length, 6);
  assert.deepEqual(Object.keys(b.observe('p1').sheets.p2[0]).sort(),
    ['species', 'item', 'ability', 'moves', 'nature', 'gender', 'level'].sort());
  assert.equal(b.observe('p1').sheets.p2[0].nature, 'Adamant');
  b.step({ p1: 'team 1234', p2: 'team 3456' });
  alternate.step({ p1: 'team 1234', p2: 'team 3412' });
  assert.deepEqual(b.observe('p1'), alternate.observe('p1'));
  assert.deepEqual(b.legalActions('p1'), alternate.legalActions('p1'));
  assert.equal(b.observe('p1').request.side.pokemon.length, 4);
  const own = b.observe('p2').events.find(line => line.startsWith('|switch|p2a:'));
  assert.match(own, /137\/137$/);
  assert.match(b.observe('p1').events.find(line => line.startsWith('|switch|p2a:')), /100\/100$/);
  assert.doesNotMatch(b.observe('p1').events.join('\n'), /\|split\||\|showteam\||gen5,|>p2 /);
  assert.throws(() => b.observe('p3'), /Unknown side/);
});

test('invalid joint choices are atomic and restored branches are independent', () => {
  const b = scenario('2534', '2314');
  const checkpoint = b.serialize();
  const fork = restore(checkpoint);
  const original = b.observe('p1');
  const copy = b.observe('p1');
  copy.request.side.pokemon[0].stats.atk = 99999;
  copy.sheets.p2[0].moves.splice(0);
  assert.deepEqual(b.observe('p1'), original);
  assert.throws(() => b.step({ p1: 'move 2 1, move 1', p2: 'switch 3, switch 3' }), /p2/);
  assert.equal(b.serialize(), checkpoint);
  const actions = { p1: 'move 2 1, move 1', p2: 'move 4, move 4' };
  b.step(actions);
  assert.deepEqual(fork.observe('p1'), original);
  fork.step(actions);
  assert.equal(fork.serialize(), b.serialize());
  assert.deepEqual(fork.observe('p2'), b.observe('p2'));
  const other = restore(checkpoint);
  other.step({ ...actions, p1: 'switch 3, move 4' });
  assert.notDeepEqual(other.observe('p1'), b.observe('p1'));
});

test('fresh matches and policy RNG streams reproduce through terminal and explicit decision caps fail', () => {
  const spec = gameSpec(0, false);
  assert.deepEqual(play(spec), play(spec));
  assert.throws(() => play(spec, 1), /Decision limit/);
  const b = createBattle({ teams: teams(), seed: spec.seed });
  const players = Object.fromEntries(['p1','p2'].map(id => [id, makePolicy(spec.policies[id], spec.policySeeds[id])]));
  let decisions = 0;
  while (!b.terminalResult() && decisions++ < 256) {
    b.step(Object.fromEntries(['p1','p2'].map(id => [id, players[id](b.observe(id), b.legalActions(id))])));
  }
  const end = b.terminalResult();
  assert.ok(end);
  assert.ok(b.observe('p1').events.some(line => line === (end.winner ? '|win|' + end.winner : '|tie')));
  assert.equal(b.observe('p1').request, null);
  assert.deepEqual(b.legalActions('p2'), []);
  assert.throws(() => b.step({ p1: null, p2: null }), /ended/);
  const copy = restore(b.serialize());
  assert.deepEqual(copy.terminalResult(), end);
  assert.deepEqual(copy.observe('p1'), b.observe('p1'));
});
