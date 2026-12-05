'use strict';
const path = require('node:path');
const { verifiedRoot, pins } = require('./dependencies.cjs');
const root = verifiedRoot('showdown');
const { Battle, Dex, TeamValidator, Teams } = require(path.join(root, 'dist/sim'));
const { extractChannelMessages } = require(path.join(root, 'dist/sim/battle'));
const FORMAT = 'gen9championsvgc2026regmd';
const SIDES = ['p1', 'p2'];

function checkFormat(id) {
  const format = Dex.formats.get(id);
  const rules = Dex.formats.getRuleTable(format);
  if (!format.exists || format.id !== id || format.mod !== 'champions' || format.gameType !== 'doubles' ||
      rules.minTeamSize !== 6 || rules.maxTeamSize !== 6 || rules.pickedTeamSize !== 4 ||
      rules.adjustLevel !== 50 || rules.evLimit !== 66) throw new Error('Unsupported format: ' + id);
  return rules;
}
if (!checkFormat(FORMAT).has('openteamsheets') || checkFormat(FORMAT + 'bo3').valueRules.get('bestof') !== '3') {
  throw new Error('Missing M-D sheet or series rule');
}
const statNames = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const fields = ['species', 'name', 'level', 'gender', 'item', 'ability', 'nature', 'moves', 'evs'];
function validateSets(team) {
  if (!Array.isArray(team) || team.length !== 6) return ['Expected six Champions sets'];
  for (const [i, set] of team.entries()) {
    if (!set || Object.keys(set).some(k => !fields.includes(k)) ||
        ['species', 'ability', 'nature'].some(k => typeof set[k] !== 'string' || !set[k]) ||
        ['species', 'ability', 'item', 'name', 'nature', 'gender'].some(k =>
          set[k] !== undefined && (typeof set[k] !== 'string' || /[\r\n|\]]/.test(set[k]))) ||
        (set.level !== undefined && set.level !== 50) ||
        (set.gender !== undefined && !['M', 'F', 'N', ''].includes(set.gender)) ||
        !Array.isArray(set.moves) || !set.moves.every(m => typeof m === 'string' && m.length && !/[\r\n|,\]]/.test(m)) ||
        !set.evs || typeof set.evs !== 'object' || Array.isArray(set.evs) ||
        Object.entries(set.evs).some(([k, v]) => !statNames.includes(k) || !Number.isInteger(v))) {
      return ['Invalid or unsupported Champions set in slot ' + (i + 1)];
    }
  }
  return TeamValidator.get(FORMAT).validateTeam(team) || [];
}
function validateTeam(input) { return validateSets(structuredClone(input)); }

function previewActions(size, count, order = []) {
  if (order.length === count) return ['team ' + order.join('')];
  const choices = [];
  for (let n = 1; n <= size; n++) {
    if (!order.includes(n)) choices.push(...previewActions(size, count, [...order, n]));
  }
  return choices;
}

function options(battle, side) {
  const req = side.activeRequest;
  if (battle.ended || !req || req.wait) return [];
  const party = req.side.pokemon;
  if (req.teamPreview) return previewActions(party.length, req.maxChosenTeamSize);
  if (party.some(p => p.reviving)) throw new Error('Unsupported Revival Blessing replacement');
  const reserves = party.flatMap((p, i) => !p.active && !p.condition.endsWith(' fnt') ? ['switch ' + (i + 1)] : []);
  const forced = req.forceSwitch;
  const need = forced && Math.min(forced.filter(Boolean).length, reserves.length);
  const slots = side.active.map((source, i) => {
    if (forced) return forced[i] ? [...reserves, 'pass'] : ['pass'];
    if (party[i].condition.endsWith(' fnt') || party[i].commanding) return ['pass'];
    const active = req.active[i];
    const actions = active.trapped ? [] : [...reserves];
    for (const [index, move] of active.moves.entries()) {
      if (move.disabled) continue;
      const targets = battle.actions.targetTypeChoices(move.target)
        ? [-2, -1, 1, 2].filter(loc => battle.validTargetLoc(loc, source, move.target)) : [0];
      for (const loc of targets) {
        const cmd = 'move ' + (index + 1) + (loc ? ' ' + loc : '');
        actions.push(cmd);
        if (active.canMegaEvo) actions.push(cmd + ' mega');
        if (active.canMegaEvoX) actions.push(cmd + ' megax');
        if (active.canMegaEvoY) actions.push(cmd + ' megay');
      }
    }
    return actions;
  });
  const result = [];
  for (const a of slots[0]) {
    for (const b of slots[1]) {
      if (a.startsWith('switch ') && a === b) continue;
      if (a.includes(' mega') && b.includes(' mega')) continue;
      if (forced && Number(a.startsWith('switch ')) + Number(b.startsWith('switch ')) !== need) continue;
      result.push(a + ', ' + b);
    }
  }
  if (!result.length) throw new Error('Unsupported empty decision');
  return result;
}

class Match {
  #config;
  #battle;
  #history = [];
  #sheets;
  #choices = {};
  constructor(config) {
    const { format = FORMAT, teams, seed } = config;
    if (format !== FORMAT) throw new Error('Only individual M-D games are supported');
    if (typeof seed !== 'string' || !/^gen5,[0-9a-f]{16}$/.test(seed)) throw new Error('Expected explicit gen5 seed');
    this.#config = structuredClone({ format, teams, seed });
    const players = {};
    for (const id of SIDES) {
      const team = structuredClone(teams[id]);
      const errors = validateSets(team);
      if (errors.length) throw new Error(id + ': ' + errors.join(' / '));
      players[id] = { name: id, team: Teams.pack(team) };
    }
    const battle = this.#battle = new Battle({ formatid: format, seed, ...players });
    battle.showOpenTeamSheets(); // Both synthetic players opt in before selecting leads.
    this.#sheets = {};
    for (const line of battle.log.filter(line => line.startsWith('|showteam|'))) {
      const [, , id, ...packed] = line.split('|');
      this.#sheets[id] = Teams.unpack(packed.join('|')).map(({ species, item, ability, moves, nature, gender, level }) =>
        ({ species, item, ability, moves, nature, gender, level }));
    }
  }
  #side(id) {
    if (!SIDES.includes(id)) throw new Error('Unknown side');
    return this.#battle.getSide(id);
  }
  observe(id) {
    const side = this.#side(id);
    const channel = side.n + 1;
    const events = extractChannelMessages(this.#battle.log.join('\n'), [channel])[channel]
      .filter(line => !/^\|(?:t:|showteam|uhtml|uhtmlchange)\|/.test(line));
    return structuredClone({ side: id, turn: this.#battle.turn, sheets: this.#sheets,
      request: this.#battle.ended ? null : side.activeRequest, events });
  }
  legalActions(id) {
    const side = this.#side(id);
    this.#choices[id] ??= options(this.#battle, side);
    return this.#choices[id].slice();
  }
  terminalResult() {
    return this.#battle.ended ? { winner: this.#battle.winner || null, turns: this.#battle.turn } : null;
  }
  step(actions) {
    if (this.#battle.ended) throw new Error('Battle already ended');
    if (!actions || Object.keys(actions).length !== 2 || !SIDES.every(id => Object.hasOwn(actions, id))) {
      throw new Error('Expected p1 and p2 choices');
    }
    for (const id of SIDES) {
      const choices = this.legalActions(id);
      if (choices.length ? !choices.includes(actions[id]) : actions[id] !== null) throw new Error('Invalid choice for ' + id);
    }
    try {
      for (const id of SIDES) {
        if (actions[id] !== null && !this.#battle.choose(id, actions[id])) {
          throw new Error('Unsupported Showdown decision: ' + id + ' ' + this.#side(id).choice.error);
        }
      }
    } catch (error) {
      // A late rejection (e.g. a privately trapped switch) must not leave the first choice queued.
      this.#battle = Match.restore(this.serialize()).#battle;
      this.#choices = {};
      throw error;
    }
    this.#history.push({ p1: actions.p1, p2: actions.p2 });
    this.#choices = {};
    return this.terminalResult();
  }
  serialize() {
    return JSON.stringify({ version: 1, engine: pins.showdown.revision, config: this.#config, history: this.#history });
  }
  static restore(serialized) {
    const data = JSON.parse(serialized);
    if (data.version !== 1 || data.engine !== pins.showdown.revision || !Array.isArray(data.history)) {
      throw new Error('Unsupported snapshot');
    }
    const match = new Match(data.config);
    for (const action of data.history) match.step(action);
    return match;
  }
}
module.exports = { createBattle: config => new Match(config), restore: Match.restore, validateTeam, FORMAT };
