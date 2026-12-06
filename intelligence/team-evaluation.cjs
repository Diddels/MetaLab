'use strict';
const { isDeepStrictEqual } = require('node:util');
const { FORMAT, createBattle, validateTeam } = require('./engine.cjs');
const { runJob } = require('./battle-runner.cjs');
const { createTeamSpace, signature } = require('./team-space.cjs');
const { pins } = require('./dependencies.cjs');
const { rng } = require('./seeds.cjs');

const objective = 'Maximize team wins plus half a point per draw in completed doubles games.';
function tally(games) {
  const score = { W: 0, L: 0, D: 0, failed: 0 };
  for (const game of games) {
    if (game.error) score.failed++;
    else if (['W', 'L', 'D'].includes(game.outcome)) score[game.outcome]++;
    else throw new Error('Missing terminal outcome');
  }
  return score;
}
function points(score) { return score.W + score.D / 2; }
function preferCandidate(before, after) {
  const count = s => s.W + s.L + s.D;
  if (before.failed || after.failed || !count(before) || count(before) !== count(after)) {
    throw new Error('Selection requires two complete, equally sized samples');
  }
  return points(after) > points(before);
}

function changesBetween(baseline, candidate) {
  const match = createBattle({ teams: { p1: baseline, p2: candidate }, seed: 'gen5,0000000000000001' });
  function stats(side, slot) {
    const mon = match.observe(side).request.side.pokemon[slot];
    return { hp: parseInt(mon.condition, 10), ...mon.stats };
  }
  return baseline.flatMap((set, i) => {
    const other = candidate[i], fields = {};
    for (const key of new Set([...Object.keys(set), ...Object.keys(other)])) {
      if (!isDeepStrictEqual(set[key], other[key])) fields[key] = { before: set[key], after: other[key] };
    }
    if (!Object.keys(fields).length) return [];
    return [{ slot: i + 1, before: set.species, after: other.species, fields,
      statsBefore: stats('p1', i), statsAfter: stats('p2', i) }];
  });
}

function rosterInterval(deltas, key) {
  if (deltas.length < 2) return null;
  const random = rng(key + '/opponent-bootstrap');
  const estimates = [];
  for (let b = 0; b < 4000; b++) {
    let sum = 0;
    for (let i = 0; i < deltas.length; i++) sum += deltas[Math.floor(random() * deltas.length)];
    estimates.push(sum / deltas.length);
  }
  estimates.sort((a, b) => a - b);
  return [estimates[99], estimates[3899]];
}

function compareBuilds({ baseline, candidate, opponents, pairs, key, version = 'v2' }) {
  if (!['v1','v2','v3'].includes(version)) throw new Error('Unsupported pilot version');
  if (typeof key !== 'string' || !key || !Number.isSafeInteger(pairs) || pairs < 1) {
    throw new Error('Supply a seed namespace and positive integer pair count');
  }
  if (!Array.isArray(opponents) || !opponents.length) throw new Error('Supply at least one opponent');
  for (const team of [baseline, candidate, ...opponents]) {
    const errors = validateTeam(team);
    if (errors.length) throw new Error(errors.join(' / '));
  }
  const changes = changesBetween(baseline, candidate);
  const series = opponents.map((team, i) => {
    const spec = { b: team, pairs, key: key + '/opponent/' + i, version };
    const before = runJob({ ...spec, a: baseline });
    const after = runJob({ ...spec, a: candidate });
    return { opponent: i + 1, before, after };
  });
  const byOpponent = series.map(s => ({ opponent: s.opponent, before: tally(s.before), after: tally(s.after) }));
  const before = tally(series.flatMap(s => s.before));
  const after = tally(series.flatMap(s => s.after));
  const complete = !before.failed && !after.failed;
  const deltas = byOpponent.map(s => (points(s.after) - points(s.before)) / (pairs * 2));
  const delta = complete ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null;
  return { version: 1, engine: pins.showdown.revision, format: FORMAT, objective,
    key, pairs, policies: ['control-' + version, 'pressure-' + version], baseline, candidate, opponents, changes,
    before, after, complete, delta, interval95: complete ? rosterInterval(deltas, key) : null, byOpponent, series };
}

function searchTeam({ profiles, startingTeam, training, holdout, key,
  rounds = ['member', 'item', 'nature', 'points'], pairs = 2, holdoutPairs = 42 }) {
  if(typeof key !== 'string' || !key || !Array.isArray(rounds) ||
      rounds.some(kind => !['member','item','nature','points','joint'].includes(kind))) {
    throw new Error('Supply a seed namespace and supported mutation rounds');
  }
  if (!Array.isArray(training) || !training.length || !Array.isArray(holdout) || !holdout.length) {
    throw new Error('Supply training and held-out opponent rosters');
  }
  const trainingSignatures = new Set(training.map(signature));
  const holdoutSignatures = new Set(holdout.map(signature));
  if (holdoutSignatures.size !== holdout.length || training.some(t => holdoutSignatures.has(signature(t))) ||
      holdoutSignatures.has(signature(startingTeam))) throw new Error('Overlapping held-out rosters');
  const space = createTeamSpace(profiles);
  const exclude = new Set([...trainingSignatures, ...holdoutSignatures]);
  let selected = structuredClone(startingTeam);
  const trials = [];
  for (const [i, kind] of rounds.entries()) {
    const trialKey = key + '/train/' + i;
    const trial = space.mutate(selected, kind, trialKey + '/proposal', exclude);
    const result = compareBuilds({ baseline: selected, candidate: trial, opponents: training, key: trialKey, pairs });
    const accepted = preferCandidate(result.before, result.after);
    trials.push({ kind, accepted, result });
    if (accepted) selected = trial;
  }
  const evaluation = compareBuilds({ baseline: startingTeam, candidate: selected, opponents: holdout,
    key: key + '/holdout', pairs: holdoutPairs });
  return { selected, trials, evaluation };
}
module.exports = { tally, preferCandidate, compareBuilds, searchTeam };
