'use strict';

const path = require('node:path');
const { verifiedRoot } = require('./dependencies.cjs');
const { FORMAT } = require('./engine.cjs');
const { Battle } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const battle = new Battle({ formatid: FORMAT });

const STATS = Object.freeze(['hp', 'atk', 'def', 'spa', 'spd', 'spe']);
const LEVEL = 50;
const CAP = 32;
const BUDGET = battle.ruleTable.evLimit;
if (BUDGET !== 66 || battle.ruleTable.adjustLevel !== LEVEL || battle.dex.currentMod !== 'champions') {
  throw Error('Unexpected Stat Point rules');
}

const { dex } = battle;
function statValue(species, nature, stat, points) {
  // The pinned implementation uses only the current stat's investment.
  return battle.statModify(species.baseStats, { nature, level: LEVEL, evs: { [stat]: points } }, stat);
}

function modifiedSpeed(raw, { stage, tailwind }) {
  const atStage = stage >= 0 ? Math.floor(raw * (2 + stage) / 2) : Math.floor(raw * 2 / (2 - stage));
  return atStage * (tailwind ? 2 : 1);
}

function integer(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function pair(value, min, max) {
  return Array.isArray(value) && value.length === 2 && integer(value[0], min, max) &&
    integer(value[1], value[0], max);
}

function record(value, fields) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Object.keys(value).every(key => fields.includes(key));
}

function knownSpecies(name) {
  if (typeof name !== 'string') return null;
  const species = dex.species.get(name);
  if (!species.exists || species.isNonstandard ||
      battle.ruleTable.isBannedSpecies(species, dex.species.get(species.baseSpecies))) return null;
  return species;
}

module.exports = { STATS, LEVEL, CAP, BUDGET, dex, statValue, modifiedSpeed, integer, pair, record, knownSpecies };
