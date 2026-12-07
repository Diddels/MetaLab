'use strict';

const { createHash } = require('node:crypto');
const { FORMAT } = require('./engine.cjs');
const { pins } = require('./dependencies.cjs');
const { STATS, LEVEL, CAP, BUDGET, dex, statValue, modifiedSpeed, integer, pair, record, knownSpecies } = require('./stat-point-rules.cjs');
const { compileDamage, DAMAGE_SKIP } = require('./stat-point-damage.cjs');

const LEGACY_INPUT_SCHEMA = 1;
const INPUT_SCHEMA = 2;
const DEFAULT_WORK_LIMIT = 100_000;
const MOVE_ORDER_SKIP = 'Unresolved or unsupported move order';
const CALLER_SKIP = 'Observation marked unsupported by caller';
const skipReasons = new Set([MOVE_ORDER_SKIP, CALLER_SKIP, ...Object.values(DAMAGE_SKIP)]);
const observationFields = {
  'raw-stat': ['stat', 'range'],
  'move-order': ['context', 'subjectFirst', 'priorities', 'opponentEffectiveSpeed', 'trickRoom', 'subjectSpeed'],
  'incoming-damage': ['context', 'attacker', 'defender', 'move', 'critical', 'before', 'after'],
  unsupported: ['originalKind', 'reason']
};

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

function compileObservation(observation, species, source, schemaVersion) {
  const { kind } = observation;
  switch (kind) {
  case 'raw-stat': {
    const { stat, range } = observation;
    if (!STATS.includes(stat) || !pair(range, 1, 9999)) throw TypeError('Invalid raw-stat observation');
    return {
      stats: [stat], model: 'pinned-unmodified-stat', normalized: { stat, range: range.slice() },
      test: stats => stats[stat] >= range[0] && stats[stat] <= range[1]
    };
  }
  case 'move-order': {
    const { context, subjectFirst, priorities, opponentEffectiveSpeed, trickRoom, subjectSpeed } = observation;
    const extended = schemaVersion === INPUT_SCHEMA;
    if (!extended && subjectSpeed !== undefined) throw TypeError('Speed modifiers require input schema 2');
    const modifiers = subjectSpeed === undefined ? { stage: 0, tailwind: false } : subjectSpeed;
    const speedLimit = extended ? (trickRoom ? 1808 : 8191) : 9999;
    if (context !== 'verified-same-order-bracket' ||
        !Array.isArray(priorities) || priorities.length !== 2 ||
        !integer(priorities[0], -7, 5) || priorities[0] !== priorities[1] ||
        !pair(opponentEffectiveSpeed, 1, speedLimit) ||
        !record(modifiers, ['stage', 'tailwind']) || !integer(modifiers.stage, -6, 6) ||
        typeof modifiers.tailwind !== 'boolean' ||
        typeof subjectFirst !== 'boolean' || typeof trickRoom !== 'boolean') {
      return { reason: MOVE_ORDER_SKIP };
    }
    // The pinned simulator truncates action speed to 13 bits after inversion.
    // Keep comparisons within the monotone part of that ordering function.
    const maximum = modifiedSpeed(statValue(species, 'Timid', 'spe', CAP), modifiers);
    if (maximum > speedLimit) return { reason: MOVE_ORDER_SKIP };
    const faster = subjectFirst !== trickRoom;
    return {
      stats: ['spe'],
      model: subjectSpeed === undefined ?
        trickRoom ? 'unmodified-subject-speed-trick-room' : 'unmodified-subject-speed' :
        'subject-speed-stage-tailwind',
      normalized: {
        context, subjectFirst, priorities: priorities.slice(),
        opponentEffectiveSpeed: opponentEffectiveSpeed.slice(), trickRoom,
        ...(subjectSpeed === undefined ? {} : { subjectSpeed: { stage: modifiers.stage, tailwind: modifiers.tailwind } })
      },
      test: stats => {
        const effective = modifiedSpeed(stats.spe, modifiers);
        return faster ? effective >= opponentEffectiveSpeed[0] : effective <= opponentEffectiveSpeed[1];
      }
    };
  }
  case 'incoming-damage': return compileDamage(observation, species, source.kind);
  default: {
    const { originalKind, reason } = observation;
    if ((originalKind !== undefined &&
        (typeof originalKind !== 'string' || !Object.hasOwn(observationFields, originalKind))) ||
        (reason !== undefined && !skipReasons.has(reason))) throw TypeError('Invalid unsupported observation metadata');
    return { reason: reason ?? CALLER_SKIP };
  }
  }
}

function budgetTable(stats, ranges) {
  const table = [Array(BUDGET + 1).fill(1)];
  for (const stat of stats) {
    const [min, max] = ranges[stat];
    const previous = table[table.length - 1];
    const next = Array.from({ length: BUDGET + 1 }, (_, limit) => {
      let count = 0;
      for (let points = min; points <= Math.min(limit, max); points++) count += previous[limit - points];
      return count;
    });
    table.push(next);
  }
  return table[stats.length];
}

function compileGroup(observations, species, source, schemaVersion) {
  const used = [];
  const skipped = [];
  const normalized = [];
  const ids = new Set();
  for (const observation of observations) {
    const fields = observation && typeof observation.kind === 'string' &&
      Object.hasOwn(observationFields, observation.kind) && observationFields[observation.kind];
    if (!fields || !record(observation, ['id', 'kind', ...fields]) ||
        typeof observation.id !== 'string' || !/^obs-[1-9][0-9]{0,5}$/.test(observation.id) || ids.has(observation.id)) {
      throw TypeError('Invalid or duplicate observation identity');
    }
    ids.add(observation.id);
    const { id, kind } = observation;
    const constraint = compileObservation(observation, species, source, schemaVersion);
    if (constraint.reason) {
      skipped.push({ id, reason: constraint.reason });
      normalized.push({ id, kind: 'unsupported', originalKind: observation.originalKind ?? kind, reason: constraint.reason });
    } else {
      used.push({ id, ...constraint });
      normalized.push({ id, kind, ...constraint.normalized });
    }
  }
  return { used, skipped, normalized };
}

function estimateStatPoints(input, options = {}) {
  if (!record(input, ['schemaVersion', 'source', 'format', 'subject', 'observations', 'alternatives']) ||
      ![LEGACY_INPUT_SCHEMA, INPUT_SCHEMA].includes(input.schemaVersion) || ![FORMAT, FORMAT + 'bo3'].includes(input.format) ||
      !record(input.source, ['kind', 'digest']) ||
      !['showdown-replay', 'cartridge-replay', 'synthetic'].includes(input.source.kind) ||
      typeof input.source.digest !== 'string' || !/^[a-f0-9]{64}$/.test(input.source.digest) ||
      !record(input.subject, ['species', 'level', 'natures', 'statPointRanges']) || input.subject.level !== LEVEL ||
      !Array.isArray(input.observations) || input.observations.length > 64 ||
      !record(options, ['maxWork', 'sampleLimit', 'expectedSourceDigest'])) {
    throw TypeError('Invalid replay Stat Point query');
  }
  const { maxWork = DEFAULT_WORK_LIMIT, sampleLimit = 0, expectedSourceDigest } = options;
  if (expectedSourceDigest !== undefined && expectedSourceDigest !== input.source.digest) {
    throw TypeError('Source digest does not match the caller’s expected digest');
  }
  if (!integer(maxWork, 1, 250_000) || !integer(sampleLimit, 0, 100)) throw TypeError('Invalid search limits');
  const species = knownSpecies(input.subject.species);
  if (!species) throw TypeError('Unknown or ineligible active species');
  const knownNatures = dex.natures.all().map(nature => nature.name).sort();
  const requestedNatures = input.subject.natures ?? knownNatures;
  if (!Array.isArray(requestedNatures) || !requestedNatures.length ||
      requestedNatures.length > knownNatures.length || [...requestedNatures].some(nature => !knownNatures.includes(nature))) {
    throw TypeError('Expected canonical nature names');
  }
  const natures = [...new Set(requestedNatures)].sort();
  const specified = input.subject.statPointRanges ?? {};
  if (!record(specified, STATS) || Object.values(specified).some(range => !pair(range, 0, CAP))) {
    throw TypeError('Invalid Stat Point domains');
  }
  const ranges = Object.fromEntries(STATS.map(stat => [stat, specified[stat]?.slice() ?? [0, CAP]]));

  const alternatives = input.alternatives === undefined ? [] : input.alternatives;
  if (input.schemaVersion === LEGACY_INPUT_SCHEMA && input.alternatives !== undefined) {
    throw TypeError('Alternative hypotheses require input schema 2');
  }
  if (!Array.isArray(alternatives) || alternatives.length > 16 ||
      [...alternatives].some(branch => !record(branch, ['id', 'observations']) ||
        typeof branch.id !== 'string' || !/^hyp-[1-9][0-9]{0,5}$/.test(branch.id) ||
        !Array.isArray(branch.observations) || !branch.observations.length) ||
      new Set(alternatives.map(branch => branch.id)).size !== alternatives.length ||
      input.observations.length + alternatives.reduce((sum, branch) => sum + branch.observations.length, 0) > 64) {
    throw TypeError('Invalid alternative hypotheses or observation budget');
  }
  const shared = compileGroup(input.observations, species, input.source, input.schemaVersion);
  const branches = alternatives.map(branch => ({
    id: branch.id, ...compileGroup(branch.observations, species, input.source, input.schemaVersion)
  }));
  const allRules = [...shared.used, ...branches.flatMap(branch => branch.used)];
  const anySkipped = shared.skipped.length > 0 || branches.some(branch => branch.skipped.length);
  const projected = STATS.filter(stat => allRules.some(rule => rule.stats.includes(stat)));
  const byStat = rules => projected.map(stat => rules.filter(rule => rule.stats.at(-1) === stat));
  const checks = byStat(shared.used);
  const branchChecks = branches.map(branch => ({ id: branch.id, checks: byStat(branch.used) }));
  const free = STATS.filter(stat => !projected.includes(stat));
  const freeWays = budgetTable(free, ranges);
  const freeMinimum = free.reduce((sum, stat) => sum + ranges[stat][0], 0);
  const fullDomain = budgetTable(STATS, ranges)[BUDGET] * natures.length;
  const points = {};
  const stats = {};
  const compatibleNatures = [];
  const bounds = Object.fromEntries(STATS.map(stat => [stat, [CAP, 0]]));
  const samples = [];
  const viableBranches = new Set();
  let work = 0;
  let truncated = false;
  let count = 0;

  function sample(index, remaining, nature) {
    if (samples.length >= sampleLimit) return;
    if (index === free.length) {
      samples.push({ nature, statPoints: Object.fromEntries(STATS.map(stat => [stat, points[stat]])) });
      return;
    }
    const stat = free[index];
    const [min, max] = ranges[stat];
    const nextMinimum = free.slice(index + 1).reduce((sum, key) => sum + ranges[key][0], 0);
    for (let value = min; value <= Math.min(max, remaining - nextMinimum) && samples.length < sampleLimit; value++) {
      points[stat] = value;
      sample(index + 1, remaining - value, nature);
    }
  }

  function search(index, remaining, nature, table, remainingBranches) {
    if (index === projected.length) {
      count += freeWays[remaining];
      for (const branch of remainingBranches) viableBranches.add(branch.id);
      for (const stat of projected) {
        bounds[stat][0] = Math.min(bounds[stat][0], points[stat]);
        bounds[stat][1] = Math.max(bounds[stat][1], points[stat]);
      }
      for (const stat of free) {
        const [min, max] = ranges[stat];
        bounds[stat][0] = min;
        bounds[stat][1] = Math.max(bounds[stat][1], Math.min(max, remaining - freeMinimum + min));
      }
      sample(0, remaining, nature);
      return;
    }
    const stat = projected[index];
    const [min, max] = ranges[stat];
    const nextMinimum = projected.slice(index + 1).reduce((sum, key) => sum + ranges[key][0], freeMinimum);
    for (let value = min; value <= Math.min(max, remaining - nextMinimum); value++) {
      if (work === maxWork) {
        truncated = true;
        return;
      }
      work++;
      points[stat] = value;
      stats[stat] = table[stat][value];
      if (checks[index].every(rule => rule.test(stats, points, nature))) {
        const applicable = remainingBranches.filter(branch => branch.checks[index].every(rule => rule.test(stats, points, nature)));
        if (!branches.length || applicable.length) search(index + 1, remaining - value, nature, table, applicable);
      }
      if (truncated) return;
    }
  }

  if (allRules.length && fullDomain) {
    for (const nature of natures) {
      const previous = count;
      const table = Object.fromEntries(projected.map(stat => [stat,
        Array.from({ length: CAP + 1 }, (_, points) => statValue(species, nature, stat, points))]));
      search(0, BUDGET, nature, table, branchChecks);
      if (count > previous) compatibleNatures.push(nature);
      if (truncated) break;
    }
  }

  const complete = !truncated && (!fullDomain || allRules.length > 0);
  const conflict = complete && count === 0;
  let status = 'inconclusive';
  if (conflict) status = 'conflict';
  else if (!allRules.length && anySkipped) status = 'unsupported';
  else if (complete && !anySkipped) status = 'compatible';
  const exact = complete && !anySkipped;
  const source = { kind: input.source.kind, digest: input.source.digest };
  const reproduction = {
    input: {
      schemaVersion: input.schemaVersion, source: { ...source }, format: input.format,
      subject: { species: species.name, level: LEVEL, natures: natures.slice(), statPointRanges: structuredClone(ranges) },
      observations: shared.normalized,
      ...(branches.length ? { alternatives: branches.map(branch => ({ id: branch.id, observations: branch.normalized })) } : {})
    },
    options: { maxWork, sampleLimit }
  };
  const queryDigest = createHash('sha256').update(JSON.stringify(canonical(reproduction))).digest('hex');
  return {
    schemaVersion: input.schemaVersion + 1, kind: 'metalab-stat-point-estimate', status, source, queryDigest, reproduction,
    engineRevision: pins.showdown.revision, calculatorRevision: pins.calc.revision,
    domain: { format: input.format, species: species.name, natures, statPointRanges: ranges, level: LEVEL, budget: BUDGET },
    observations: { used: shared.used.map(rule => rule.id), skipped: shared.skipped },
    assumptions: shared.used.map(({ id, model }) => ({ id, model })),
    ...(branches.length ? { alternatives: branches.map(branch => ({
      id: branch.id,
      status: complete ? viableBranches.has(branch.id) ? 'viable-under-supported-observations' : 'excluded' : 'undetermined',
      used: branch.used.map(({ id, model }) => ({ id, model })),
      skipped: branch.skipped
    })) } : {}),
    coverage: { fullDomain, projectedStats: projected, work, maxWork, truncated, completeForSupportedObservations: complete },
    feasibleCount: exact || conflict ? count : null,
    compatibleNatures: complete ? compatibleNatures : null,
    statPointRanges: complete && count ? bounds : null,
    samples
  };
}

module.exports = { estimateStatPoints };
