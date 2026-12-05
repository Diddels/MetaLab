'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verifiedRoot } = require('../dependencies.cjs');
verifiedRoot('calc');
const { Generations } = require('../.deps/reference/data');
const { Pokemon, Field, Move, calculate } = require('../.deps/reference/adaptable');
const { scenario, turn, teams, seed } = require('./scenario.cjs');
const { createBattle } = require('../engine.cjs');
const gen = Generations.get(0);
const asPokemon = set => new Pokemon(gen, set.species, set);

test('all six stats for each of the 12 submitted sets agree with the separate Champions calculator', () => {
  const roster = teams();
  const match = createBattle({ teams: roster, seed });
  for (const id of ['p1', 'p2']) {
    match.observe(id).request.side.pokemon.forEach((entry, i) => {
      const expected = asPokemon(roster[id][i]).rawStats;
      assert.deepEqual({ ...entry.stats, hp: Number(entry.condition.split('/')[0]) }, expected, entry.ident);
    });
  }
});

for (const fixture of [
  { target: 1, move: 'Dragon Claw', pick: '2435', action: 'move 2 1, move 4', response: 'move 3, move 4' },
  { target: 4, move: 'Earthquake', pick: '5431', action: 'move 1, move 4', response: 'move 2 2, move 4' },
]) {
  test('seeded ' + fixture.move + ' damage covers every distinct noncritical reference roll', () => {
    const roster = teams();
    const target = roster.p2[fixture.target];
    const hp = asPokemon(target).rawStats.hp;
    const rolls = isCrit => calculate(gen, asPokemon(roster.p1[1]), asPokemon(target),
      new Move(gen, fixture.move, { isCrit }), new Field({ gameType: 'Doubles' })).damage;
    const normal = new Set(rolls(false));
    const crit = new Set(rolls(true).map(n => Math.min(n, hp)));
    const observed = new Set();
    for (let i = 0; i < 128; i++) {
      const seed = 'gen5,' + i.toString(16).padStart(16, '0');
      const match = scenario('2134', fixture.pick, roster, seed);
      const log = turn(match, fixture.action, fixture.response, 'p2');
      const damage = log.find(line => line.startsWith('|-damage|p2a: ' + target.species + '|'));
      assert.ok(damage, log.join('\n'));
      const loss = hp - parseInt(damage.split('|')[3], 10);
      const critical = log.some(line => line.startsWith('|-crit|p2a:'));
      assert.ok((critical ? crit : normal).has(loss), [target.species, seed, loss, damage].join(' '));
      if (!critical) observed.add(loss);
    }
    assert.deepEqual(observed, normal);
  });
}

test('official Flash Fire change persists through Mega Heatran in a paired control', () => {
  const losses = [];
  for (const charged of [false, true]) {
    const roster = teams();
    roster.p1[0].moves[0] = 'Flamethrower';
    roster.p2[4].item = 'Heatranite';
    const match = scenario('1625', '5341', roster);
    const first = turn(match, charged ? 'move 1 1, move 4' : 'move 4, move 4', 'move 2 1, move 4');
    assert.equal(first.some(s => s.includes('-start|p2a: Heatran|ability: Flash Fire')), charged);
    const log = turn(match, 'move 2 2, move 4', 'move 1 1 mega, move 4');
    assert.ok(log.some(s => s.startsWith('|-mega|p2a: Heatran')));
    assert.ok(!log.some(s => s.includes('|-crit|')));
    const damage = log.find(s => s.startsWith('|-damage|p1a: Charizard|'));
    const [remaining, max] = damage.split('|')[3].split('/').map(Number);
    losses.push(max - remaining);
  }
  // An ordinary random damage roll alone cannot produce this difference (100/85).
  assert.ok(losses[1] > losses[0] * 100 / 85, losses.join(', '));
  assert.deepEqual(losses, [67, 102]); // Seed-specific regression, not cartridge damage evidence.
});
