'use strict';

const { parseReplay } = require('./replay-parser.cjs');
const { estimateStatPoints } = require('./stat-point-estimator.cjs');
const { CAP, LEVEL, dex, statValue, modifiedSpeed, knownSpecies } = require('./stat-point-rules.cjs');

const damageMoves = new Set(['Dragon Claw', 'Earth Power']);

function speedRange(actor, modifiers) {
  const species = knownSpecies(actor.form);
  if (!species) return null;
  const natures = actor.registered.nature ? [actor.registered.nature] : dex.natures.all().map(nature => nature.name);
  return [
    Math.min(...natures.map(nature => modifiedSpeed(statValue(species, nature, 'spe', 0), modifiers))),
    Math.max(...natures.map(nature => modifiedSpeed(statValue(species, nature, 'spe', CAP), modifiers)))
  ];
}

function evaluateReplay(bytes, options) {
  const parsed = parseReplay(bytes, options);
  const { source, derived } = parsed;
  if (source.gameType !== 'doubles') {
    return { schemaVersion: 1, kind: 'metalab-replay-evaluation', source,
      counts: null, classification: 'separate-singles-cohort', observations: [], estimates: [] };
  }
  const observations = [];
  const groups = new Map();

  function add(kind, eventIds, status, reason, actor, constraint) {
    const row = { kind, eventIds, status, reason };
    observations.push(row);
    if (actor) Object.assign(row, { actorId: actor.actorId, form: actor.form });
    if (!constraint) return;
    const key = actor.actorId + ':' + actor.form;
    if (!groups.has(key)) groups.set(key, {
      actor, subject: { species: actor.form, level: LEVEL,
        ...(actor.registered?.nature ? { natures: [actor.registered.nature] } : {}) },
      observations: [], rows: []
    });
    const group = groups.get(key);
    if (group.observations.length >= 64) {
      row.status = 'unsupported';
      row.reason = 'observation-budget';
      return;
    }
    const normalized = { id: 'obs-' + observations.length, ...constraint };
    row.constraintId = normalized.id;
    group.observations.push(normalized);
    group.rows.push(row);
  }

  for (const { eventId, target, unresolvedState } of derived.hpReadings) {
    const hp = target.hp;
    if (hp.unit === 'fainted') continue;
    if (hp.unit !== 'exact') {
      add('max-hp', [eventId], 'inconclusive', hp.unit === 'unverified-hp'
        ? 'public-hp-unit-unverified' : 'percentage-does-not-establish-max-hp');
    } else if (target.level !== LEVEL || target.volatiles.length || unresolvedState || !knownSpecies(target.form)) {
      add('max-hp', [eventId], 'unsupported', 'active-form-or-level-unresolved');
    } else {
      add('max-hp', [eventId], 'usable', null, target, { kind: 'raw-stat', stat: 'hp', range: [hp.max, hp.max] });
    }
  }

  for (const hit of derived.damage) {
    const { eventId, actorId, action, residual } = hit;
    const links = action ? [action.eventId, eventId] : [eventId];
    if (residual || !action || action.target?.actorId !== actorId || action.damageEvents !== 1 ||
        action.called || action.multiHit) {
      add('damage', links, 'unsupported', 'residual-or-unresolved-single-hit');
    } else if (!damageMoves.has(action.move)) {
      add('damage', links, 'unsupported', 'damage-move-outside-pinned-model');
    } else if (action.unresolvedState || action.state.weather || action.state.field.length ||
        Object.values(action.state.sides).some(effects => effects.length) || !hit.before ||
        [action.user, action.target].some(actor => !actor.stages || Object.values(actor.stages).some(Boolean) ||
          actor.status || actor.volatiles.length || actor.item === null || actor.ability === null)) {
      add('damage', links, 'unsupported', 'damage-context-not-established');
    } else {
      add('damage', links, 'inconclusive', 'attacker-stat-points-unobserved');
    }
  }

  for (const { first, second, reason } of derived.order) {
    const eventIds = [first.eventId, second.eventId];
    for (const [user, other, firstAction] of [[first.user, second.user, true], [second.user, first.user, false]]) {
      if (reason) { add('move-order', eventIds, 'unsupported', reason, user); continue; }
      const state = first.state;
      const modifiers = actor => ({ stage: actor.stages.spe, tailwind: state.tailwind[actor.side] });
      const opponentEffectiveSpeed = speedRange(other, modifiers(other));
      const species = knownSpecies(user.form);
      if (!opponentEffectiveSpeed || !species) {
        add('move-order', eventIds, 'unsupported', 'ineligible-active-form', user);
        continue;
      }
      const max = state.trickRoom ? 1808 : 8191;
      if (opponentEffectiveSpeed[1] > max || modifiedSpeed(statValue(species, 'Timid', 'spe', CAP), modifiers(user)) > max) {
        add('move-order', eventIds, 'unsupported', 'action-speed-wrap-unresolved', user);
        continue;
      }
      add('move-order', eventIds, 'usable', null, user, {
        kind: 'move-order', context: 'verified-same-order-bracket', priorities: [0, 0],
        subjectFirst: firstAction, opponentEffectiveSpeed, trickRoom: state.trickRoom, subjectSpeed: modifiers(user)
      });
    }
  }

  const estimates = [];
  const evidence = { kind: source.kind, digest: source.digest };
  for (const group of groups.values()) {
    const { actor, subject, rows } = group;
    // Process observations in protocol order for marginal attribution.
    const ordered = rows.map((row, i) => ({ row, constraint: group.observations[i] })).sort((a, b) => {
      const turnPosition = row => Number(row.eventIds.at(-1).slice('event-'.length));
      return turnPosition(a.row) - turnPosition(b.row);
    });
    const query = { schemaVersion: 2, source: evidence, format: source.format, subject, observations: [] };
    let previous;
    let combined;
    for (const { row, constraint } of ordered) {
      const independent = estimateStatPoints({ ...query, observations: [constraint] });
      query.observations.push(constraint);
      combined = query.observations.length === 1 ? independent : estimateStatPoints(query);
      const before = previous === undefined ? combined.coverage.fullDomain : previous;
      const after = combined.feasibleCount;
      row.independentDomain = independent.coverage.fullDomain;
      row.independentFeasibleCount = independent.feasibleCount;
      row.remainingBefore = before;
      row.remainingAfter = after;
      row.eliminated = before !== null && after !== null ? before - after : null;
      if (after === null) {
        row.status = 'inconclusive';
        row.reason = 'bounded-search';
      }
      previous = after;
    }
    estimates.push({ actorId: actor.actorId, form: actor.form, estimate: combined });
  }

  const counts = { usable: 0, unsupported: 0, inconclusive: 0 };
  for (const row of observations) counts[row.status]++;
  return { schemaVersion: 1, kind: 'metalab-replay-evaluation', source,
    classification: 'vgc', counts, observations, estimates,
    uncertainty: [
      'Public Showdown HP does not identify a hidden maximum.',
      'Opponent Speed intervals cover legal allocations and retain ties. Intervals for separate observations are outer bounds.',
      'Unknown attacker builds were not filled in to force damage constraints.'
    ],
    diagnostics: { directEvents: parsed.observed.length, parserIssues: parsed.issues.length,
      executedMoves: parsed.observed.filter(event => event.kind === 'move').length }
  };
}

module.exports = { evaluateReplay };
