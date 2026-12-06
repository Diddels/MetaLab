'use strict';

const { createHash } = require('node:crypto');
const { FORMAT } = require('./engine.cjs');
const { pins } = require('./dependencies.cjs');
const { STATS, LEVEL, CAP, BUDGET, dex, statValue, integer, pair, record, knownSpecies } = require('./stat-point-rules.cjs');
const { compileDamage, DAMAGE_SKIP } = require('./stat-point-damage.cjs');

const INPUT_SCHEMA = 1;
const RESULT_SCHEMA = 2;
const DEFAULT_WORK_LIMIT = 100_000;
const MOVE_ORDER_SKIP = 'Unresolved or unsupported move order';
const CALLER_SKIP = 'Observation marked unsupported by caller';
const skipReasons = new Set([MOVE_ORDER_SKIP, CALLER_SKIP, ...Object.values(DAMAGE_SKIP)]);
const observationFields = {
  'raw-stat': ['stat', 'range'],
  'move-order': ['context', 'subjectFirst', 'priorities', 'opponentEffectiveSpeed', 'trickRoom'],
  'incoming-damage': ['context', 'attacker', 'defender', 'move', 'critical', 'before', 'after'],
  unsupported: ['originalKind', 'reason']
};

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

function compileObservation(observation, species, source) {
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
    const { context, subjectFirst, priorities, opponentEffectiveSpeed, trickRoom } = observation;
    if (context !== 'verified-same-order-bracket' ||
        !Array.isArray(priorities) || priorities.length !== 2 ||
        !integer(priorities[0], -7, 5) || priorities[0] !== priorities[1] ||
        !pair(opponentEffectiveSpeed, 1, 9999) ||
        typeof subjectFirst !== 'boolean' || typeof trickRoom !== 'boolean') {
      return { reason: MOVE_ORDER_SKIP };
    }
    const faster = subjectFirst !== trickRoom;
    return {
      stats: ['spe'],
      model: trickRoom ? 'unmodified-subject-speed-trick-room' : 'unmodified-subject-speed',
      normalized: {
        context, subjectFirst, priorities: priorities.slice(),
        opponentEffectiveSpeed: opponentEffectiveSpeed.slice(), trickRoom
      },
      test: stats => faster ? stats.spe >= opponentEffectiveSpeed[0] : stats.spe <= opponentEffectiveSpeed[1]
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

function estimateStatPoints(input, options = {}) {
  if (!record(input, ['schemaVersion', 'source', 'format', 'subject', 'observations']) ||
      input.schemaVersion !== INPUT_SCHEMA || ![FORMAT, FORMAT + 'bo3'].includes(input.format) ||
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

  const observed = [];
  const skipped = [];
  const normalizedObservations = [];
  const ids = new Set();
  for (const observation of input.observations) {
    const fields = observation && typeof observation.kind === 'string' &&
      Object.hasOwn(observationFields, observation.kind) && observationFields[observation.kind];
    if (!fields || !record(observation, ['id', 'kind', ...fields]) ||
        typeof observation.id !== 'string' || !/^obs-[1-9][0-9]{0,5}$/.test(observation.id) || ids.has(observation.id)) {
      throw TypeError('Invalid or duplicate observation identity');
    }
    ids.add(observation.id);
    const { id, kind } = observation;
    const constraint = compileObservation(observation, species, input.source);
    if (constraint.reason) {
      skipped.push({ id, reason: constraint.reason });
      normalizedObservations.push({ id, kind: 'unsupported', originalKind: observation.originalKind ?? kind, reason: constraint.reason });
    } else {
      observed.push({ id, ...constraint });
      normalizedObservations.push({ id, kind, ...constraint.normalized });
    }
  }

  const projected = STATS.filter(stat => observed.some(rule => rule.stats.includes(stat)));
  const checks = projected.map(stat => observed.filter(rule => rule.stats.at(-1) === stat));
  const free = STATS.filter(stat => !projected.includes(stat));
  const freeWays = budgetTable(free, ranges);
  const freeMinimum = free.reduce((sum, stat) => sum + ranges[stat][0], 0);
  const fullDomain = budgetTable(STATS, ranges)[BUDGET] * natures.length;
  const points = {};
  const stats = {};
  const compatibleNatures = [];
  const bounds = Object.fromEntries(STATS.map(stat => [stat, [CAP, 0]]));
  const samples = [];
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

  function search(index, remaining, nature, table) {
    if (index === projected.length) {
      count += freeWays[remaining];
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
        search(index + 1, remaining - value, nature, table);
      }
      if (truncated) return;
    }
  }

  if (observed.length && fullDomain) {
    for (const nature of natures) {
      const previous = count;
      const table = Object.fromEntries(projected.map(stat => [stat,
        Array.from({ length: CAP + 1 }, (_, points) => statValue(species, nature, stat, points))]));
      search(0, BUDGET, nature, table);
      if (count > previous) compatibleNatures.push(nature);
      if (truncated) break;
    }
  }

  const complete = !truncated && (!fullDomain || observed.length > 0);
  const conflict = complete && count === 0;
  let status = 'inconclusive';
  if (conflict) status = 'conflict';
  else if (!observed.length && skipped.length) status = 'unsupported';
  else if (complete && !skipped.length) status = 'compatible';
  const exact = complete && !skipped.length;
  const source = { kind: input.source.kind, digest: input.source.digest };
  const reproduction = {
    input: {
      schemaVersion: INPUT_SCHEMA, source: { ...source }, format: input.format,
      subject: { species: species.name, level: LEVEL, natures: natures.slice(), statPointRanges: structuredClone(ranges) },
      observations: normalizedObservations
    },
    options: { maxWork, sampleLimit }
  };
  const queryDigest = createHash('sha256').update(JSON.stringify(canonical(reproduction))).digest('hex');
  return {
    schemaVersion: RESULT_SCHEMA, kind: 'metalab-stat-point-estimate', status, source, queryDigest, reproduction,
    engineRevision: pins.showdown.revision, calculatorRevision: pins.calc.revision,
    domain: { format: input.format, species: species.name, natures, statPointRanges: ranges, level: LEVEL, budget: BUDGET },
    observations: { used: observed.map(rule => rule.id), skipped },
    assumptions: observed.map(({ id, model }) => ({ id, model })),
    coverage: { fullDomain, projectedStats: projected, work, maxWork, truncated, completeForSupportedObservations: complete },
    feasibleCount: exact || conflict ? count : null,
    compatibleNatures: complete ? compatibleNatures : null,
    statPointRanges: complete && count ? bounds : null,
    samples
  };
}

module.exports = { estimateStatPoints };
