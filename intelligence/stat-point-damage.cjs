'use strict';

const { verifiedRoot } = require('./dependencies.cjs');
const { STATS, LEVEL, CAP, BUDGET, dex, statValue, integer, record, knownSpecies } = require('./stat-point-rules.cjs');

const moves = new Map([['dragonclaw', 'def'], ['earthpower', 'spd']]);
const abilities = new Set(['roughskin', 'pressure', 'flashfire', 'dragonsmaw', 'clearbody', 'cursedbody', 'armortail']);
const attackerItems = new Set(['', 'softsand', 'choiceband', 'choicespecs', 'lifeorb']);
const defenderItems = new Set(['', 'assaultvest', 'shucaberry']);

function hpObservation(value, sourceKind) {
  if (!record(value, ['unit', 'value', 'max'])) throw TypeError('Expected normalized HP observation');
  if (value.unit === 'exact' && integer(value.max, 1, 9999) && integer(value.value, 0, value.max)) return true;
  if (value.unit === 'showdown-percent' && value.max === undefined && integer(value.value, 0, 100)) {
    return sourceKind === 'showdown-replay' || sourceKind === 'synthetic';
  }
  throw TypeError('Unsupported or invalid HP representation');
}

function hpInterval(observation, max) {
  const { unit, value } = observation;
  if (unit === 'exact') return observation.max === max ? [value, value] : null;
  if (value === 0) return [0, 0];
  // Champions displays floor(100 * HP / maxHP), clamped to 1 while alive.
  // Ignoring the optional colour at 20/50 keeps every consistent HP value.
  const lo = value === 1 ? 1 : Math.ceil(value * max / 100);
  const hi = Math.min(max, Math.ceil((value + 1) * max / 100) - 1);
  return lo <= hi ? [lo, hi] : null;
}

function knownAbility(name, species) {
  if (typeof name !== 'string') return null;
  const ability = dex.abilities.get(name);
  return abilities.has(ability.id) && Object.values(species.abilities).includes(ability.name) ? ability : null;
}

function knownItem(name, items) {
  if (typeof name !== 'string') return null;
  const item = dex.items.get(name);
  return items.has(item.id) && (item.exists || name === '') ? item : null;
}

function normalizedPoints(points) {
  return record(points, STATS) && STATS.every(stat => integer(points[stat], 0, CAP)) &&
    STATS.reduce((sum, stat) => sum + points[stat], 0) <= BUDGET;
}

function compileDamage(observation, subject, sourceKind) {
  const { context, attacker, defender, move, critical, before, after } = observation;
  if (context !== 'verified-neutral-single-hit' || sourceKind === 'cartridge-replay') {
    return { reason: 'Unsupported damage context or source' };
  }
  if (!record(attacker, ['species', 'nature', 'item', 'ability', 'statPoints']) ||
      !record(defender, ['item', 'ability']) || typeof move !== 'string' || typeof critical !== 'boolean') {
    return { reason: 'Unresolved or unsupported damage hypotheses' };
  }
  const attackSpecies = knownSpecies(attacker.species);
  if (!attackSpecies || attackSpecies.battleOnly || subject.battleOnly) {
    return { reason: 'Unsupported attacker or active form' };
  }
  const attackNature = typeof attacker.nature === 'string' && dex.natures.get(attacker.nature);
  const attackAbility = knownAbility(attacker.ability, attackSpecies);
  const defendAbility = knownAbility(defender.ability, subject);
  const attackItem = knownItem(attacker.item, attackerItems);
  const defendItem = knownItem(defender.item, defenderItems);
  const attackMove = dex.moves.get(move);
  const defense = moves.get(attackMove.id);
  if (!attackNature?.exists || !attackAbility || !defendAbility || !attackItem || !defendItem ||
      !defense || !normalizedPoints(attacker.statPoints)) {
    return { reason: 'Unresolved or unsupported damage hypotheses' };
  }
  if (!hpObservation(before, sourceKind) || !hpObservation(after, sourceKind)) {
    return { reason: 'Unsupported HP scale for this source' };
  }
  if (before.value === 0) throw TypeError('Expected a living target before damage');

  verifiedRoot('calc');
  const { Generations } = require('./.deps/reference/data');
  const { Pokemon, Move, Field, calculate } = require('./.deps/reference/adaptable');
  const gen = Generations.get(0);
  const source = new Pokemon(gen, attackSpecies.name, {
    level: LEVEL, nature: attackNature.name, ability: attackAbility.name,
    item: attackItem.name, evs: attacker.statPoints
  });
  const offense = defense === 'def' ? 'atk' : 'spa';
  if (source.rawStats[offense] !== statValue(attackSpecies, attackNature.name, offense, attacker.statPoints[offense])) {
    return { reason: 'Calculator and simulator disagree on attacker stat' };
  }
  const rolls = new Map();
  function test(stats, points, nature) {
    const start = hpInterval(before, stats.hp);
    const end = hpInterval(after, stats.hp);
    if (!start || !end) return false;
    const combatDefense = stats[defense];
    if (!rolls.has(combatDefense)) {
      // The supported moves, abilities and items have no max-HP-dependent damage modifier.
      const target = new Pokemon(gen, subject.name, {
        level: LEVEL, nature, ability: defendAbility.name, item: defendItem.name, evs: { [defense]: points[defense] }
      });
      if (target.rawStats[defense] !== combatDefense) throw Error('Calculator and simulator disagree on defender stat');
      const damage = calculate(gen, source, target,
        new Move(gen, attackMove.name, { isCrit: critical }), new Field({ gameType: 'Doubles' })).damage;
      const outcomes = Array.isArray(damage) ? damage : [damage];
      if (!outcomes.length || outcomes.some(value => !integer(value, 0, 99999))) {
        throw Error('Expected single-hit damage rolls');
      }
      rolls.set(combatDefense, outcomes);
    }
    return rolls.get(combatDefense).some(loss => loss > 0 &&
      Math.max(0, start[0] - loss) <= end[1] && Math.max(0, start[1] - loss) >= end[0]);
  }
  return { stats: ['hp', defense], model: 'calculator-neutral-single-hit', test };
}

module.exports = { compileDamage };
