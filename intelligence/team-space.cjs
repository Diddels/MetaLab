'use strict';
const path = require('node:path');
const { verifiedRoot } = require('./dependencies.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const { validateTeam } = require('./engine.cjs');
const { rng } = require('./seeds.cjs');
const items = Dex.mod('champions').items;
const isMegaStone = name => Boolean(items.get(name).megaStone);
const movesFor = (profile, item) => profile.movesByItem?.[item] ?? profile.moves;
const signature = team => team.map(s => s.species).sort().join('|');
const pick = (list, random) => list[Math.floor(random() * list.length)];
function shuffle(list, random) {
  const values = [...list];
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
function natures(attack) {
  return attack === 'atk' ? ['Adamant', 'Jolly', 'Brave', 'Careful', 'Impish'] :
    ['Modest', 'Timid', 'Quiet', 'Calm', 'Bold'];
}
function spread(a, random) {
  // Allocate the 66 integer points across the attacking stat, Speed and the three bulk stats.
  const second = pick(['hp','spe','def','spd'], random);
  const weights = { [a]: 1 + 3 * random(), [second]: 2 + 3 * random() };
  for (const k of ['hp','spe','def','spd']) weights[k] ??= random() ** 2;
  const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  for (let n = 0; n < 66; n++) {
    const available = Object.keys(weights).filter(k => evs[k] < 32);
    let roll = random() * available.reduce((sum,k) => sum + weights[k], 0);
    const stat = available.find(k => (roll -= weights[k]) < 0) || available.at(-1);
    evs[stat]++;
  }
  return evs;
}

function createTeamSpace(profiles) {
  const pool = structuredClone(profiles);
  if (!Array.isArray(pool) || !pool.length || pool.some(p => !p.species || !p.ability || !['atk','spa'].includes(p.attack) || !Array.isArray(p.moves) || !p.moves.length || !Array.isArray(p.items) || !p.items.length)) throw Error('Invalid candidate profiles');
  const profile = set => pool.find(p => p.species === set.species && p.items.includes(set.item) &&
    p.ability === set.ability && movesFor(p,set.item).length === set.moves.length &&
    movesFor(p,set.item).every(m => set.moves.includes(m)));
  function makeSet(p, occupied, random) {
    const item = pick(p.items.filter(i => !occupied.has(i) && (!isMegaStone(i) || [...occupied].filter(isMegaStone).length < 2)), random);
    if (!item) return null;
    return { species: p.species, ability: p.ability, level: 50, item, moves: [...movesFor(p,item)],
      nature: pick(natures(p.attack), random), evs: spread(p.attack, random) };
  }
  function canJoin(p, team) {
    return !team.some(s => s.species === p.species) &&
      (!p.items.every(isMegaStone) || team.filter(s => isMegaStone(s.item)).length < 2);
  }
  function makeField(count, key, exclude = new Set()) {
    if (!Number.isSafeInteger(count) || count < 1) throw Error('Expected a positive team count');
    const random = rng(key), teams = [], used = new Set(exclude), counts = new Map(pool.map(p => [p,0]));
    for (let attempt = 0; teams.length < count && attempt < Math.max(200, count * 12); attempt++) {
      const team = [];
      for (let i = 0; i < 6; i++) {
        const options = shuffle(pool.filter(p => canJoin(p,team)), random).sort((a,b) => counts.get(a) - counts.get(b));
        if (!options.length) break;
        const set = makeSet(options[0], new Set(team.map(s => s.item)), random);
        if (!set) break;
        team.push(set);
      }
      const sig = signature(team);
      if (team.length !== 6 || used.has(sig)) continue;
      const problems = validateTeam(team);
      if (problems.length) throw Error(problems.join('\n'));
      teams.push(team);
      used.add(sig);
      for (const s of team) counts.set(profile(s), counts.get(profile(s)) + 1);
    }
    if (teams.length !== count) throw Error('Could not generate distinct legal rosters');
    return teams;
  }
  function mutate(team, kind, key, excluded = new Set()) {
    if (!team.every(profile)) throw Error('Roster contains an unlisted species or item');
    const random = rng(key);
    for (let attempt = 0; attempt < 160; attempt++) {
      const trial = structuredClone(team);
      const i = Math.floor(random() * 6), s = trial[i], p = profile(s);
      const others = trial.filter((_, n) => n !== i);
      if (kind === 'member' || kind === 'joint') {
        const available = pool.filter(q => q.species !== s.species && canJoin(q,others));
        if (!available.length) continue;
        const replacement = makeSet(pick(available, random), new Set(others.map(x => x.item)), random);
        if (!replacement) continue;
        trial[i] = replacement;
        if (excluded.has(signature(trial))) continue;
        if (kind === 'joint') {
          const partner = pick(others, random), q = profile(partner);
          partner.nature = pick(natures(q.attack), random);
          partner.evs = spread(q.attack, random);
        }
      } else if (kind === 'item') {
        const allowed = p.items.filter(item => !team.some(x => x.item === item) && (!isMegaStone(item) || others.filter(x => isMegaStone(x.item)).length < 2));
        if (!allowed.length) continue;
        s.item = pick(allowed, random);
        s.moves = [...movesFor(p,s.item)];
      } else if (kind === 'nature') {
        s.nature = pick(natures(p.attack).filter(n => n !== s.nature), random);
      } else if (kind === 'points') {
        s.evs = spread(p.attack, random);
      } else throw Error('Unknown mutation');
      const errors = validateTeam(trial);
      if (errors.length) throw Error(errors.join('\n'));
      return trial;
    }
    throw Error('No legal candidate under mutation constraints');
  }
  return { profile, makeField, mutate };
}
module.exports = { createTeamSpace, signature };
