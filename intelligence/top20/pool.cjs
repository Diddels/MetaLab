'use strict';
const { createHash } = require('node:crypto');
const { validateTeam } = require('../engine.cjs');

// The first 20 groups of the December 4 Doubles watchlist, including both listed Garchomp forms.
// Each row holds the legal starting species, ability, attacking stat, moves and candidate items.
const rows = [
  ['Rillaboom','Grassy Surge','atk','Fake Out|Grassy Glide|Wood Hammer|High Horsepower','Miracle Seed|Assault Vest|Sitrus Berry|Choice Band'],
  ['Heatran','Flash Fire','spa','Heat Wave|Earth Power|Flash Cannon|Protect','Heatranite'],
  ['Sneasler','Unburden','atk','Close Combat|Dire Claw|Acrobatics|Protect','White Herb|Focus Sash|Grassy Seed'],
  ['Whimsicott','Prankster','spa','Tailwind|Moonblast|Energy Ball|Protect','Focus Sash|Mental Herb|Sitrus Berry|Fairy Feather'],
  ['Regidrago',"Dragon's Maw",'spa','Dragon Energy|Dragon Pulse|Earth Power|Protect','Dragon Fang|Choice Scarf|Life Orb|Choice Specs'],
  ['Regieleki','Transistor','spa','Electroweb|Thunderbolt|Volt Switch|Protect','Magnet|Focus Sash|Life Orb|Choice Specs'],
  ['Primarina','Liquid Voice','spa','Hyper Voice|Moonblast|Ice Beam|Protect','Mystic Water|Fairy Feather|Sitrus Berry|Life Orb'],
  ['Charizard','Blaze','spa','Heat Wave|Flamethrower|Solar Beam|Protect','Charizardite Y'],
  ['Froslass','Cursed Body','spa','Blizzard|Shadow Ball|Icy Wind|Protect','Froslassite'],
  ['Raichu','Lightning Rod','spa','Thunder|Thunderbolt|Focus Blast|Protect','Raichunite Y'],
  ['Garchomp','Rough Skin','atk','Earthquake|Dragon Claw|Rock Slide|Protect','Soft Sand|Yache Berry|Lum Berry|Life Orb'],
  ['Garchomp','Rough Skin','spa','Earth Power|Dragon Pulse|Flamethrower|Protect','Garchompite Z'],
  ['Basculegion','Adaptability','atk','Wave Crash|Last Respects|Aqua Jet|Protect','Mystic Water|Spell Tag|Choice Scarf|Life Orb'],
  ['Incineroar','Intimidate','atk','Fake Out|Flare Blitz|Darkest Lariat|Parting Shot','Sitrus Berry|Shuca Berry|Eject Button|Charcoal'],
  ['Gholdengo','Good as Gold','spa','Make It Rain|Shadow Ball|Thunderbolt|Protect','Metal Coat|Life Orb|Spell Tag|Choice Specs'],
  ['Farigiraf','Armor Tail','spa','Trick Room|Psychic|Hyper Voice|Protect','Sitrus Berry|Colbur Berry|Twisted Spoon|Mental Herb'],
  ['Indeedee-F','Psychic Surge','spa','Follow Me|Psychic|Helping Hand|Protect','Psychic Seed|Sitrus Berry|Rocky Helmet|Twisted Spoon'],
  ['Kingambit','Defiant','atk','Kowtow Cleave|Iron Head|Sucker Punch|Protect','Black Glasses|Metal Coat|Life Orb|Lum Berry'],
  ['Salamence','Intimidate','atk','Double-Edge|Dragon Claw|Tailwind|Protect','Salamencite'],
  ['Dondozo','Unaware','atk','Wave Crash|Heavy Slam|Earthquake|Protect','Leftovers|Sitrus Berry|Mystic Water|Rocky Helmet'],
  ['Floette-Eternal','Flower Veil','spa','Dazzling Gleam|Moonblast|Psychic|Protect','Floettite'],
];
const pool = rows.map(([species, ability, attack, moves, items]) =>
  ({ species, ability, attack, moves: moves.split('|'), items: items.split('|') }));
const digest = value => createHash('sha256').update(value).digest('hex');
function rng(key) {
  let i = 0;
  return () => parseInt(digest(key + '/' + i++).slice(0, 8), 16) / 2 ** 32;
}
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
const profile = set => pool.find(p => p.species === set.species && p.items.includes(set.item));
const signature = team => team.map(s => s.species).sort().join('|');
function makeSet(p, occupied, random) {
  const item = pick(p.items.filter(i => !occupied.has(i)), random);
  if (!item) return null;
  return { species: p.species, ability: p.ability, level: 50, item, moves: [...p.moves],
    nature: pick(natures(p.attack), random), evs: spread(p.attack, random) };
}
function canJoin(p, team) {
  return !team.some(s => s.species === p.species) &&
    (p.items.length > 1 || team.filter(s => profile(s).items.length === 1).length < 2);
}
function makeField(count, key, exclude = new Set()) {
  const random = rng(key), teams = [], used = new Set(exclude), counts = new Map(pool.map(p => [p,0]));
  for (let attempt = 0; teams.length < count && attempt < 200; attempt++) {
    const team = [];
    for (let i = 0; i < 6; i++) {
      const options = shuffle(pool.filter(p => canJoin(p,team)), random).sort((a,b) => counts.get(a) - counts.get(b));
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
function mutate(team, kind, key, excluded) {
  const random = rng(key);
  for (let attempt = 0; attempt < 160; attempt++) {
    const trial = structuredClone(team);
    const i = Math.floor(random() * 6), s = trial[i], p = profile(s);
    const others = trial.filter((_, n) => n !== i);
    if (kind === 'member' || kind === 'joint') {
      const available = pool.filter(q => q.species !== s.species && canJoin(q,others));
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
      const allowed = p.items.filter(item => !team.some(x => x.item === item));
      if (!allowed.length) continue;
      s.item = pick(allowed, random);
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
module.exports = { pool, profile, makeField, mutate, signature, digest, rng };
