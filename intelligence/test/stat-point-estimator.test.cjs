'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { estimateStatPoints, FORMAT, validateTeam } = require('../index.cjs');
const { scenario, teams } = require('./scenario.cjs');

const keys = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const source = { kind: 'synthetic', digest: createHash('sha256').update('synthetic stat points').digest('hex') };
const query = (observations, subject = {}, kind = source.kind) => ({
  schemaVersion: 1, source: { ...source, kind }, format: FORMAT,
  subject: { species: 'Garchomp', level: 50, natures: ['Jolly'], ...subject }, observations
});
const raw = (num, stat, min, max = min) => ({ id: 'obs-' + num, kind: 'raw-stat', stat, range: [min, max] });
const order = (speed, overrides = {}) => ({
  id: 'obs-1', kind: 'move-order', context: 'verified-same-order-bracket',
  priorities: [0, 0], opponentEffectiveSpeed: [speed, speed], subjectFirst: true, trickRoom: false, ...overrides
});
const total = spread => Object.values(spread).reduce((a, b) => a + b, 0);

test('matches an independent exhaustive oracle with two natures, a coupled budget and narrow raw stats', () => {
  const ranges = { hp: [30, 32], atk: [27, 30], def: [0, 3], spa: [0, 3], spd: [0, 3], spe: [0, 4] };
  const observations = [raw(1, 'hp', 213, 214), raw(2, 'spe', 136, 140), raw(3, 'atk', 175, 179)];
  const input = query(observations, { natures: ['Timid', 'Jolly'], statPointRanges: ranges });
  const result = estimateStatPoints(input, { sampleLimit: 100 });

  const base = { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 };
  const changes = { Jolly: { spa: 90, spe: 110 }, Timid: { atk: 90, spe: 110 } };
  const expected = [];
  for (const [nature, modifiers] of Object.entries(changes)) {
    for (let hp = 30; hp <= 32; hp++) for (let atk = 27; atk <= 30; atk++) {
      for (let def = 0; def <= 3; def++) for (let spa = 0; spa <= 3; spa++) {
        for (let spd = 0; spd <= 3; spd++) for (let spe = 0; spe <= 4; spe++) {
          const points = { hp, atk, def, spa, spd, spe };
          if (total(points) > 66) continue;
          const compatible = observations.every(({ stat, range }) => {
            const unmodified = base[stat] + points[stat] + (stat === 'hp' ? 75 : 20);
            const value = Math.floor(unmodified * (modifiers[stat] ?? 100) / 100);
            return value >= range[0] && value <= range[1];
          });
          if (compatible) expected.push({ nature, statPoints: points });
        }
      }
    }
  }
  assert.ok(expected.length > 0);
  assert.equal(result.status, 'compatible');
  assert.equal(result.feasibleCount, expected.length);
  for (const stat of keys) {
    const values = expected.map(candidate => candidate.statPoints[stat]);
    assert.deepEqual(result.statPointRanges[stat], [Math.min(...values), Math.max(...values)]);
  }
  for (const candidate of result.samples) assert.ok(expected.some(row => JSON.stringify(candidate) === JSON.stringify(row)));
  assert.deepEqual(result.compatibleNatures, [...new Set(expected.map(row => row.nature))]);
});

test('counts unknown stats exactly, including incomplete allocations and all eligible nature labels', () => {
  const input = query([raw(1, 'hp', 215)], { natures: undefined });
  const result = estimateStatPoints(input);
  const combinations = (n, k) => Array.from({ length: k }, (_, i) => n - i).reduce((a, b) => a * b, 1) /
    Array.from({ length: k }, (_, i) => i + 1).reduce((a, b) => a * b, 1);
  // Fixed HP at 32 leaves 34 points to distribute among five stats, with each capped at 32.
  assert.equal(result.feasibleCount, 25 * (combinations(39, 5) - 5 * combinations(6, 5)));
  assert.equal(result.coverage.work, 25 * 33);
  assert.deepEqual(result.statPointRanges.hp, [32, 32]);
  assert.deepEqual(result.statPointRanges.atk, [0, 32]);
});

test('keeps possible speed ties under normal order and Trick Room', () => {
  const subject = { statPointRanges: { spe: [19, 21] } };
  const normal = estimateStatPoints(query([order(156)], subject));
  const inverted = estimateStatPoints(query([order(156, { trickRoom: true })], subject));
  // Jolly Garchomp with 20 SP has 156 Speed.
  assert.deepEqual(normal.statPointRanges.spe, [20, 21]);
  assert.deepEqual(inverted.statPointRanges.spe, [19, 20]);
  assert.equal(estimateStatPoints(query([order(156, { priorities: [1, 0] })], subject)).status, 'unsupported');
  assert.equal(estimateStatPoints(query([order(156, { context: 'possible-quick-claw' })], subject)).status, 'unsupported');
});

test('distinguishes empty, contradictory, partial, unsupported and truncated evidence', () => {
  const empty = estimateStatPoints(query([]));
  assert.equal(empty.status, 'inconclusive');
  assert.equal(empty.feasibleCount, null);
  const conflict = estimateStatPoints(query([raw(1, 'hp', 183), raw(2, 'hp', 184)]));
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.feasibleCount, 0);
  assert.equal(conflict.statPointRanges, null);
  const unsupported = { id: 'obs-2', kind: 'unsupported' };
  const partial = estimateStatPoints(query([raw(1, 'hp', 183), unsupported]));
  assert.equal(partial.status, 'inconclusive');
  assert.equal(partial.feasibleCount, null);
  assert.deepEqual(partial.statPointRanges.hp, [0, 0]);
  assert.deepEqual(partial.observations.skipped.map(row => row.id), ['obs-2']);
  const capped = estimateStatPoints(query([raw(1, 'hp', 183, 215)]), { maxWork: 1, sampleLimit: 1 });
  assert.equal(capped.status, 'inconclusive');
  assert.equal(capped.coverage.truncated, true);
  assert.equal(capped.coverage.work, 1);
  assert.equal(capped.feasibleCount, null);
  assert.equal(capped.statPointRanges, null);
  assert.equal(capped.samples.length, 1);
});

test('enforces bounds with the pinned team validator and discloses an empty legal domain', () => {
  const roster = teams().p1;
  assert.deepEqual(validateTeam(roster), []);
  roster[0].evs = { hp: 33 };
  assert.match(validateTeam(roster).join(' '), /more than 32 Stat Points/);
  roster[0].evs = { hp: 3, spa: 32, spe: 32 };
  assert.match(validateTeam(roster).join(' '), /more than this format's limit of 66/);
  assert.throws(() => estimateStatPoints(query([], { statPointRanges: { hp: [0, 33] } })), /Stat Point domains/);
  const impossible = estimateStatPoints(query([raw(1, 'hp', 215)], { statPointRanges: { hp: [32, 32], spe: [32, 32], def: [3, 3] } }));
  assert.equal(impossible.status, 'conflict');
  assert.equal(impossible.coverage.fullDomain, 0);
});

test('retains the true spread under exact and rounded HP from pinned simulator damage', () => {
  const rosters = teams();
  const attacker = rosters.p1[1];
  const defender = rosters.p2[3];
  defender.item = '';
  const match = scenario('2634', '4351', rosters);
  const start = Object.fromEntries(['p1', 'p2'].map(side => [side, match.observe(side).events.length]));
  match.step({ p1: 'move 2 1, move 4', p2: 'move 3 1, move 4' });
  const readings = Object.fromEntries(['p1', 'p2'].map(side => {
    const events = match.observe(side).events.slice(start[side]);
    const line = events.find(event => event.startsWith('|-damage|p2a: Metagross|'));
    assert.ok(line, 'Expected observed Dragon Claw damage');
    return [side, line.split('|')[3].split('/').map(Number)];
  }));
  const critical = match.observe('p2').events.slice(start.p2).some(event => event.startsWith('|-crit|p2a:'));
  assert.equal(readings.p1[0], Math.floor(100 * readings.p2[0] / readings.p2[1]));
  const hit = {
    id: 'obs-1', kind: 'incoming-damage', context: 'verified-neutral-single-hit',
    attacker: {
      species: attacker.species, nature: attacker.nature, ability: attacker.ability, item: attacker.item,
      statPoints: Object.fromEntries(keys.map(stat => [stat, attacker.evs[stat] ?? 0]))
    },
    defender: { ability: defender.ability, item: defender.item }, move: 'Dragon Claw', critical
  };
  const subject = { species: defender.species, natures: [defender.nature] };
  const exactObservation = {
    ...hit, before: { unit: 'exact', value: readings.p2[1], max: readings.p2[1] },
    after: { unit: 'exact', value: readings.p2[0], max: readings.p2[1] }
  };
  const roundedObservation = {
    ...hit, before: { unit: 'showdown-percent', value: 100 },
    after: { unit: 'showdown-percent', value: readings.p1[0] }
  };
  const exact = estimateStatPoints(query([exactObservation], subject));
  const rounded = estimateStatPoints(query([roundedObservation], subject, 'showdown-replay'));
  assert.equal(exact.status, 'compatible');
  assert.equal(rounded.status, 'compatible');
  assert.deepEqual(exact.statPointRanges.hp, [defender.evs.hp, defender.evs.hp]);
  assert.ok(rounded.feasibleCount >= exact.feasibleCount);
  for (const result of [exact, rounded]) {
    assert.ok(result.statPointRanges.def[0] === 0);
    assert.ok(result.feasibleCount < result.coverage.fullDomain);
  }
  const known = { ...subject, statPointRanges: Object.fromEntries(keys.map(stat => {
    const points = defender.evs[stat] ?? 0;
    return [stat, [points, points]];
  })) };
  assert.equal(estimateStatPoints(query([exactObservation], known)).feasibleCount, 1);
  assert.equal(estimateStatPoints(query([roundedObservation], known, 'showdown-replay')).feasibleCount, 1);
  const unknown = estimateStatPoints(query([{
    ...hit, defender: { ability: defender.ability, item: null }
  }], subject));
  assert.equal(unknown.status, 'unsupported');
  assert.equal(unknown.feasibleCount, null);
});

test('matches pinned Earth Power through a known Shuca Berry and supports a known-spread witness', () => {
  const rosters = teams();
  const attacker = {
    species: 'Regidrago', nature: 'Modest', ability: "Dragon's Maw", item: 'Choice Specs',
    evs: { hp: 2, spa: 32, spe: 32 }, moves: ['Earth Power', 'Dragon Energy', 'Draco Meteor', 'Dragon Pulse']
  };
  rosters.p1[1] = attacker;
  const defender = rosters.p2[4];
  const match = scenario('2634', '5341', rosters);
  const start = match.observe('p2').events.length;
  match.step({ p1: 'move 1 1, move 4', p2: 'move 2 1, move 4' });
  const log = match.observe('p2').events.slice(start);
  assert.ok(log.some(line => line.includes('|Shuca Berry')));
  const line = log.find(event => event.startsWith('|-damage|p2a: Heatran|'));
  assert.ok(line, 'Expected observed Earth Power damage');
  const [hp, max] = line.split('|')[3].split('/').map(Number);
  const critical = log.some(event => event.startsWith('|-crit|p2a:'));
  const statPointRanges = Object.fromEntries(keys.map(stat => {
    const points = defender.evs[stat] ?? 0;
    return [stat, [points, points]];
  }));
  const subject = { species: defender.species, natures: [defender.nature], statPointRanges };
  const hit = {
    id: 'obs-1', kind: 'incoming-damage', context: 'verified-neutral-single-hit', move: 'Earth Power', critical,
    attacker: {
      species: attacker.species, nature: attacker.nature, ability: attacker.ability, item: attacker.item,
      statPoints: Object.fromEntries(keys.map(stat => [stat, attacker.evs[stat] ?? 0]))
    },
    defender: { ability: defender.ability, item: defender.item },
    before: { unit: 'exact', value: max, max },
    after: { unit: 'exact', value: hp, max }
  };
  const result = estimateStatPoints(query([hit], subject));
  assert.equal(result.status, 'compatible');
  assert.equal(result.feasibleCount, 1);
  const { input, options } = JSON.parse(JSON.stringify(result.reproduction));
  assert.deepEqual(input.observations[0], hit);
  assert.deepEqual(estimateStatPoints(input, options), result);
  assert.equal(estimateStatPoints(query([{ ...hit, context: 'possible-screen' }], subject)).status, 'unsupported');
  assert.equal(estimateStatPoints(query([hit], subject, 'cartridge-replay')).status, 'unsupported');
});

test('is deterministic without mutating input or accepting replay identifiers and unverifiable digests', () => {
  const input = query([raw(1, 'hp', 183), raw(2, 'spe', 134, 142)]);
  const copy = structuredClone(input);
  assert.deepEqual(estimateStatPoints(input, { sampleLimit: 2 }), estimateStatPoints(copy, { sampleLimit: 2 }));
  assert.deepEqual(input, copy);
  assert.equal(estimateStatPoints({ ...input, format: FORMAT + 'bo3' }).domain.format, FORMAT + 'bo3');
  assert.equal(estimateStatPoints(input, { expectedSourceDigest: source.digest }).source.digest, source.digest);
  assert.throws(() => estimateStatPoints(input, { expectedSourceDigest: 'a'.repeat(64) }), /Source digest/);
  assert.throws(() => estimateStatPoints({ ...input, source: { ...source, digest: 'unknown' } }), /Invalid replay/);
  assert.throws(() => estimateStatPoints({ ...input, source: { ...source, replayURL: 'private' } }), /Invalid replay/);
  assert.throws(() => estimateStatPoints(query([raw(1, 'hp', 183), raw(1, 'spe', 134)])), /duplicate/);
});

test('a fresh process reproduces a serialized estimate without the caller’s query', () => {
  const moveOrder = order(156, { id: 'obs-2' });
  const rejected = order(156, { id: 'obs-3', context: 'arbitrary-private-caller-text' });
  const original = query([raw(1, 'hp', 183), moveOrder, rejected], { species: 'garchomp' });
  const result = estimateStatPoints(original, { maxWork: 100, sampleLimit: 2, expectedSourceDigest: source.digest });
  assert.equal(result.schemaVersion, 2);
  assert.equal(result.status, 'inconclusive');
  assert.deepEqual(result.statPointRanges.spe, [20, 32]);
  assert.deepEqual(result.reproduction.input.observations.slice(0, 2), [raw(1, 'hp', 183), moveOrder]);
  assert.deepEqual(result.reproduction.input.observations[2], {
    id: 'obs-3', kind: 'unsupported', originalKind: 'move-order', reason: result.observations.skipped[0].reason
  });
  assert.ok(!JSON.stringify(result).includes(rejected.context));

  const serialized = JSON.stringify(result);
  moveOrder.opponentEffectiveSpeed[0] = 100;
  assert.equal(JSON.stringify(result), serialized);
  const rebuilt = execFileSync(process.execPath, ['-e', `
    const { readFileSync } = require('node:fs');
    const { estimateStatPoints } = require(process.argv[1]);
    const { reproduction } = JSON.parse(readFileSync(0, 'utf8'));
    process.stdout.write(JSON.stringify(estimateStatPoints(reproduction.input, reproduction.options)));
  `, require.resolve('../index.cjs')], { input: serialized, encoding: 'utf8' });
  assert.equal(rebuilt, serialized);
});

test('normalized observation values and effective limits are bound to the query digest', () => {
  const estimate = estimateStatPoints(query([order(156)]), { maxWork: 1, sampleLimit: 1 });
  assert.equal(estimate.coverage.truncated, true);
  const { input, options } = JSON.parse(JSON.stringify(estimate.reproduction));
  assert.deepEqual(estimateStatPoints(input, options), estimate);

  input.observations[0].opponentEffectiveSpeed = [157, 157];
  assert.notEqual(estimateStatPoints(input, options).queryDigest, estimate.queryDigest);
  input.observations[0].opponentEffectiveSpeed = [156, 156];
  assert.notEqual(estimateStatPoints(input, { ...options, maxWork: 2 }).queryDigest, estimate.queryDigest);
  assert.throws(() => estimateStatPoints(query([{
    id: 'obs-1', kind: 'unsupported', reason: 'arbitrary-private-caller-text'
  }])), /unsupported observation metadata/);
});
