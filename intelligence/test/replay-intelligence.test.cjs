'use strict';

const { createHash } = require('node:crypto');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseReplay, evaluateReplay, estimateStatPoints, FORMAT } = require('../index.cjs');
const { scenario, teams } = require('./scenario.cjs');

const BO3 = FORMAT + 'bo3';
const testSwitches = [
  '|switch|p1a: Synthetic label A|Garchomp, L50|100/100',
  '|switch|p1b: Synthetic partner A|Farigiraf, L50|100/100',
  '|switch|p2a: Synthetic label B|Metagross, L50|100/100',
  '|switch|p2b: Synthetic partner B|Gengar, L50|100/100'
];
const pack = roster => roster.map(set => [
  set.species, '', set.item, set.ability, set.moves.join(','), set.nature, '', '', '', '', '50'
].join('|')).join(']');
const header = () => {
  const roster = teams();
  return ['|gametype|doubles', '|showteam|p1|' + pack(roster.p1), '|showteam|p2|' + pack(roster.p2), '|start|'];
};
const showdown = (lines, format = BO3) => Buffer.from(JSON.stringify({
  id: format + '-12345-syntheticaccesstoken', formatid: format, players: ['unused-test-a', 'unused-test-b'],
  log: lines.join('\n')
}));
const battle = (lines, format = BO3) => showdown([...header(), ...testSwitches, ...lines, '|win|unused-test-a'], format);

test('recovers protocol series and game numbers without retaining token, player or nickname strings', () => {
  const bytes = battle([
    '|uhtml|bestof|<div>Game 2 <a href="/game-bestof3-gen9championsvgc2026regmdbo3-54321-syntheticaccesstoken">Series</a></div>',
    '|turn|1'
  ]);
  const replay = parseReplay(bytes);
  const output = JSON.stringify(replay);
  assert.equal(replay.source.digest, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(replay.source.gameId, BO3 + '-12345');
  assert.equal(replay.source.seriesId, 'game-bestof3-' + BO3 + '-54321');
  assert.equal(replay.source.gameIndex, 2);
  assert.equal(replay.source.linkage, 'protocol-room');
  assert.doesNotMatch(output, /syntheticaccesstoken|unused-test-a|Synthetic label A/);
  const sheet = replay.observed.find(event => event.kind === 'team-sheet');
  assert.equal(sheet.members[1].nature, 'Jolly');
  assert.equal(sheet.members[1].statPoints, null);
  const unknown = parseReplay(battle(['|turn|1']));
  assert.equal(unknown.source.linkage, 'missing');
  assert.equal(unknown.source.seriesId, null);
  const ambiguous = parseReplay(battle([
    '|uhtml|bestof|Game 1 <a href="/game-bestof3-gen9championsvgc2026regmdbo3-54321">Series</a>',
    '|uhtml|bestof|Game 2 <a href="/game-bestof3-gen9championsvgc2026regmdbo3-54321">Series</a>',
    '|turn|1'
  ]));
  assert.equal(ambiguous.source.linkage, 'ambiguous');
  assert.equal(ambiguous.source.gameIndex, null);
});

test('separates singles and rejects incoherent game types, private split logs and reversed turns', () => {
  const singles = showdown(['|gametype|singles', '|turn|1', '|tie|'], 'gen9championsbssregmd');
  assert.equal(evaluateReplay(singles).classification, 'separate-singles-cohort');
  assert.equal(evaluateReplay(singles).counts, null);
  assert.throws(() => parseReplay(showdown(['|gametype|singles'])), /coherent .* log/);
  assert.throws(() => parseReplay(battle(['|split|p1', '|turn|1'])), /coherent .* log/);
  assert.throws(() => parseReplay(battle(['|turn|2', '|turn|1'])), /chronology/);
});

test('does not combine an orphan series link with an orphan game number', () => {
  const parsed = parseReplay(battle([
    '|uhtml|bestof|<a href="/game-bestof3-gen9championsvgc2026regmdbo3-54321">Series</a>',
    '|uhtml|bestof|<span>Game 2</span>',
    '|turn|1'
  ]));
  assert.equal(parsed.source.linkage, 'ambiguous');
  assert.equal(parsed.source.seriesId, null);
});

test('rejects a conflicting protocol game type and gates Pledge move order', () => {
  assert.throws(() => parseReplay(battle(['|gametype|singles', '|turn|1'])), /coherent .* log/);
  const parsed = parseReplay(battle([
    '|turn|1', '|move|p2a: Synthetic label B|Iron Head|p1a: Synthetic label A',
    '|move|p1b: Synthetic partner A|Grass Pledge|p2a: Synthetic label B'
  ]));
  assert.equal(parsed.derived.order[0].reason, 'order-context-changed');
});

test('retains the state before each action while later HP, items, ability, boosts and field conditions change', () => {
  const parsed = parseReplay(battle([
    '|turn|1', '|-weather|RainDance', '|-fieldstart|move: Electric Terrain',
    '|-sidestart|p2: unused-test-b|move: Tailwind', '|-boost|p2a: Synthetic label B|spe|1',
    '|move|p1a: Synthetic label A|Dragon Claw|p2a: Synthetic label B',
    '|-damage|p2a: Synthetic label B|50/100y',
    '|-enditem|p2a: Synthetic label B|Metal Coat',
    '|-ability|p2a: Synthetic label B|Pressure',
    '|-unboost|p2a: Synthetic label B|spe|2',
    '|-fieldend|move: Electric Terrain', '|-sideend|p2: unused-test-b|move: Tailwind',
    '|-weather|none', '|-fieldstart|move: Trick Room',
    '|move|p2a: Synthetic label B|Iron Head|p1a: Synthetic label A',
    '|-damage|p1a: Synthetic label A|70/100'
  ]));
  const [change] = parsed.derived.damage;
  assert.equal(change.before.value, 100);
  assert.deepEqual(change.after, { unit: 'showdown-percent', value: 50, color: 'y', status: null });
  assert.equal(change.action.state.weather, 'raindance');
  assert.equal(change.action.state.terrain, 'electricterrain');
  assert.equal(change.action.state.tailwind.p2, true);
  assert.equal(change.action.target.stages.spe, 1);
  assert.equal(change.action.target.item, 'Metal Coat');
  assert.equal(change.action.target.itemSource, 'registered');
  const [pair] = parsed.derived.order;
  assert.equal(pair.second.state.trickRoom, true);
  assert.equal(pair.second.state.tailwind.p2, false);
  assert.equal(pair.second.user.stages.spe, -1);
  assert.equal(pair.second.user.abilitySource, 'observed-event');
  assert.equal(pair.second.user.item, '');
  assert.equal(pair.reason, 'order-context-changed');
});

test('uses the post-Mega form on the same actor and keeps uncertain order effects unsupported', () => {
  const roster = teams();
  const lines = [
    '|gametype|doubles', '|showteam|p1|' + pack(roster.p1), '|showteam|p2|' + pack(roster.p2),
    '|switch|p1a: Synthetic label A|Charizard, L50|100/100', ...testSwitches.slice(1),
    '|turn|1', '|detailschange|p1a: Synthetic label A|Charizard-Mega-Y, L50',
    '|-mega|p1a: Synthetic label A|Charizard|Charizardite Y', '|-weather|SunnyDay',
    '|move|p1a: Synthetic label A|Solar Beam|p2a: Synthetic label B',
    '|move|p2a: Synthetic label B|Iron Head|p1a: Synthetic label A',
    '|-activate|p2a: Synthetic label B|item: Quick Claw'
  ];
  const parsed = parseReplay(showdown(lines));
  const mega = parsed.observed.find(event => event.kind === 'mega');
  assert.equal(mega.form, 'Charizard-Mega-Y');
  const pair = parsed.derived.order[0];
  assert.equal(pair.first.user.actorId, mega.actorId);
  assert.equal(pair.first.user.ability, 'Drought');
  assert.equal(pair.first.user.abilitySource, 'catalogue-active-form');
  assert.ok(pair.reason);
});

test('unhandled persistent effects cannot become usable order evidence on the next turn', () => {
  const parsed = parseReplay(battle([
    '|turn|1', '|-transform|p1a: Synthetic label A|p2a: Synthetic label B',
    '|turn|2', '|move|p1a: Synthetic label A|Dragon Claw|p2a: Synthetic label B',
    '|move|p2a: Synthetic label B|Iron Head|p1a: Synthetic label A'
  ]));
  assert.deepEqual(parsed.issues.map(({ reason, tag }) => [reason, tag]), [['unsupported-protocol-event', '-transform']]);
  assert.equal(parsed.derived.order[0].reason, 'order-context-changed');
});

test('a missing turn keeps subsequent order unresolved', () => {
  const parsed = parseReplay(battle([
    '|turn|1', '|turn|3',
    '|move|p1a: Synthetic label A|Dragon Claw|p2a: Synthetic label B',
    '|move|p2a: Synthetic label B|Iron Head|p1a: Synthetic label A'
  ]));
  assert.equal(parsed.issues[0].reason, 'turn-state-gap');
  assert.equal(parsed.derived.order[0].reason, 'order-context-changed');
});

test('plain public JSON cannot disclose synthetic or player-channel max HP', () => {
  const bytes = battle(['|turn|1', '|-damage|p1a: Synthetic label A|133/197']);
  const publicReplay = parseReplay(bytes);
  const syntheticTrace = parseReplay(bytes, { synthetic: true });
  assert.equal(publicReplay.source.kind, 'showdown-replay');
  assert.equal(syntheticTrace.source.kind, 'synthetic');
  const last = replay => replay.derived.hpReadings.at(-1).target.hp;
  assert.deepEqual(last(publicReplay), { unit: 'unverified-hp', value: 1, status: null });
  assert.equal(last(syntheticTrace).max, 197);
  assert.ok(evaluateReplay(bytes).observations.some(observation => observation.reason === 'public-hp-unit-unverified'));
  assert.equal(evaluateReplay(bytes).estimates.length, 0);
});

test('does not use later ordinary moves after untracked swaps or under the Grass Pledge swamp', () => {
  const attacks = [
    '|move|p1a: Synthetic label A|Dragon Claw|p2a: Synthetic label B',
    '|move|p2a: Synthetic label B|Iron Head|p1a: Synthetic label A'
  ];
  assert.equal(parseReplay(battle(['|turn|1', ...attacks])).derived.order[0].reason, null);
  for (const effect of ['Skill Swap', 'move: Speed Swap']) {
    const parsed = parseReplay(battle(['|turn|1', '|-activate|p1b: Synthetic partner A|' + effect,
      '|turn|2', ...attacks]));
    assert.ok(parsed.issues.some(issue => issue.reason === 'untracked-persistent-modifier'));
    assert.equal(parsed.derived.order[0].reason, 'order-context-changed');
  }
  const parsed = parseReplay(battle(['|turn|1', '|-sidestart|p1: unused-test-a|move: Grass Pledge',
    '|turn|2', ...attacks, '|-sideend|p1: unused-test-a|move: Grass Pledge', '|turn|3', ...attacks]));
  assert.deepEqual(parsed.derived.order.map(pair => pair.reason), ['effective-speed-unresolved', null]);
});

test('a known spread survives automatic extraction from a complete pinned simulator trace', () => {
  const roster = teams();
  const match = scenario('2634', '4351', roster);
  match.step({ p1: 'move 2 1, move 4', p2: 'move 3 1, move 4' });
  const events = match.observe('p2').events.slice();
  events.splice(1, 0, '|showteam|p1|' + pack(roster.p1), '|showteam|p2|' + pack(roster.p2));
  const evaluated = evaluateReplay(showdown(events, FORMAT), { synthetic: true });
  const metagross = evaluated.estimates.find(entry => entry.form === 'Metagross');
  assert.ok(metagross);
  assert.deepEqual(metagross.estimate.statPointRanges.hp, [32, 32]);
  assert.ok(metagross.estimate.feasibleCount < metagross.estimate.coverage.fullDomain);
  const points = roster.p2[3].evs;
  for (const [stat, range] of Object.entries(metagross.estimate.statPointRanges)) {
    assert.ok((points[stat] ?? 0) >= range[0] && (points[stat] ?? 0) <= range[1]);
  }
  const { input, options } = metagross.estimate.reproduction;
  const fixed = Object.fromEntries(Object.keys(metagross.estimate.statPointRanges).map(stat => {
    const value = points[stat] ?? 0;
    return [stat, [value, value]];
  }));
  assert.equal(estimateStatPoints({ ...input, subject: { ...input.subject, statPointRanges: fixed } }, options).feasibleCount, 1);
  assert.ok(evaluated.observations.some(observation => observation.eliminated > 0));
  assert.ok(evaluated.observations.some(observation => observation.kind === 'damage' && observation.status !== 'usable'));
});

test('pinned Tailwind and Trick Room turns both generate the correct normalized order conditions', () => {
  const roster = teams();
  roster.p2[0] = { ...roster.p1[5], item: '' };
  const match = scenario('2541', '3124', roster);
  match.step({ p1: 'move 2 2, move 1', p2: 'move 3 1, move 1' });
  match.step({ p1: 'move 2 2, move 4', p2: 'move 3 1, move 4' });
  const events = match.observe('p1').events;
  events.splice(1, 0, '|showteam|p1|' + pack(roster.p1), '|showteam|p2|' + pack(roster.p2));
  const bytes = showdown(events, FORMAT);
  const eligible = parseReplay(bytes).derived.order.filter(pair => !pair.reason);
  assert.deepEqual(eligible.map(({ first, second }) => [first.user.form, second.user.form]), [
    ['Garchomp', 'Gengar'], ['Gengar', 'Garchomp']
  ]);
  const row = evaluateReplay(bytes, { synthetic: true }).estimates.find(entry => entry.form === 'Garchomp');
  const { input, options } = row.estimate.reproduction;
  assert.ok(input.observations.some(observation => observation.kind === 'raw-stat'));
  const orderRows = input.observations.filter(observation => observation.kind === 'move-order');
  assert.deepEqual(orderRows.map(obs => [obs.subjectFirst, obs.trickRoom, obs.subjectSpeed]), [
    [true, false, { stage: 0, tailwind: true }], [false, true, { stage: 0, tailwind: true }]
  ]);
  const statPointRanges = { spe: [32, 32] };
  assert.ok(estimateStatPoints({ ...input, subject: { ...input.subject, statPointRanges } }, options).feasibleCount > 0);
});

const source = { kind: 'synthetic', digest: 'c'.repeat(64) };
const order = (id, speed, subjectFirst, data = {}) => ({
  id: 'obs-' + id, kind: 'move-order', context: 'verified-same-order-bracket',
  priorities: [0, 0], opponentEffectiveSpeed: [speed, speed], subjectFirst, trickRoom: false, ...data
});
const speedQuery = (observations, alternatives) => ({
  schemaVersion: 2, source, format: FORMAT,
  subject: { species: 'Garchomp', natures: ['Jolly'], level: 50,
    statPointRanges: { hp: [0, 0], atk: [0, 0], def: [0, 0], spa: [0, 0], spd: [0, 0], spe: [18, 22] } },
  observations, alternatives
});

test('intersects observations across turns within each hypothetical build and counts the union once', () => {
  const hypotheses = [
    { id: 'hyp-1', observations: [order(1, 155, true), order(2, 156, false)] },
    { id: 'hyp-2', observations: [order(1, 156, true), order(2, 157, false)] },
    { id: 'hyp-3', observations: [order(1, 158, true), order(2, 154, false)] }
  ];
  const result = estimateStatPoints(speedQuery([], hypotheses), { sampleLimit: 10 });
  assert.equal(result.schemaVersion, 3);
  assert.equal(result.feasibleCount, 3);
  assert.deepEqual(result.statPointRanges.spe, [19, 21]);
  assert.deepEqual(result.samples.map(sample => sample.statPoints.spe), [19, 20, 21]);
  assert.deepEqual(result.alternatives.map(branch => branch.status), [
    'viable-under-supported-observations', 'viable-under-supported-observations', 'excluded'
  ]);
  const { input, options } = JSON.parse(JSON.stringify(result.reproduction));
  assert.deepEqual(estimateStatPoints(input, options), result);

  const partial = estimateStatPoints(speedQuery([], [...hypotheses, {
    id: 'hyp-4', observations: [{ id: 'obs-1', kind: 'unsupported' }]
  }]));
  assert.equal(partial.status, 'inconclusive');
  assert.equal(partial.feasibleCount, null);
  assert.deepEqual(partial.statPointRanges.spe, [18, 22]);
});

test('preserves ties with Speed stage and Tailwind and rejects possible Trick Room wrap', () => {
  const modified = { subjectSpeed: { stage: -1, tailwind: true } };
  const observations = [order(1, 208, true, modified), order(2, 208, false, modified)];
  // Both 156 and 157 Speed become 208 after stage rounding and Tailwind.
  const result = estimateStatPoints(speedQuery(observations));
  assert.equal(result.feasibleCount, 2);
  assert.deepEqual(result.statPointRanges.spe, [20, 21]);
  assert.throws(() => estimateStatPoints({ ...speedQuery(observations), schemaVersion: 1 }), /require input schema 2/);
  assert.equal(estimateStatPoints({
    ...speedQuery([order(1, 156, true, { trickRoom: true, subjectSpeed: { stage: 6, tailwind: true } })]),
    subject: { species: 'Regieleki', level: 50 }
  }).status, 'unsupported');
});
