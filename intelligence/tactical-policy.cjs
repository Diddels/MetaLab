'use strict';
const path = require('node:path');
const { verifiedRoot } = require('./dependencies.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const dex = Dex.mod('champions');
const { rng, pilotRng } = require('./seeds.cjs');
const stats = new Map(), effectiveness = new Map();
const normalConversion = {Aerilate:'Flying', Pixilate:'Fairy', Refrigerate:'Ice', Galvanize:'Electric'};
function species(name) {
  if (!stats.has(name)) stats.set(name, dex.species.get(name));
  return stats.get(name);
}
function factor(type, mon) {
  const key = type + '/' + mon.id;
  if (!effectiveness.has(key)) effectiveness.set(key, dex.getImmunity(type, mon.types) ? 2 ** dex.getEffectiveness(type, mon.types) : 0);
  return effectiveness.get(key);
}
function mega(sheet) {
  const item = dex.items.get(sheet.item);
  const target = item.megaStone;
  if (typeof target === 'string') return species(target);
  if (target && typeof target === 'object') {
    const name = target[sheet.species];
    if (name) return species(name);
  }
  return species(sheet.species);
}
function affinity(attacker, defender) {
  return Math.max(...attacker.types.map(t => factor(t,defender)));
}
function field(view) {
  const board = { p1: [null,null], p2: [null,null] };
  const tailwind = { p1: false, p2: false };
  const veil = { p1: false, p2: false };
  let room = false, terrain = '', weather = '', viewTurn = 0;
  for (const line of view.events) {
    const [, event, ident = '', data = '', condition = ''] = line.split('|');
    const side = ident.slice(0,2), slot = ident[2] === 'a' ? 0 : 1;
    if (event === 'switch' || event === 'drag') {
      board[side][slot] = { species: data.split(',')[0], hp: fraction(condition), joined: viewTurn };
    } else if (event === 'detailschange') {
      if (board[side]?.[slot]) board[side][slot].species = data.split(',')[0];
    } else if (event === '-damage' || event === '-heal') {
      if (board[side]?.[slot]) board[side][slot].hp = fraction(data);
    } else if (event === 'faint') {
      board[side][slot] = null;
    } else if (event === 'move' && board[side]?.[slot]) {
      board[side][slot].lastMove = data;
    } else if (event === '-sidestart' || event === '-sideend') {
      if (data.includes('Tailwind')) tailwind[side] = event === '-sidestart';
      if (data === 'move: Aurora Veil') veil[side] = event === '-sidestart';
    } else if (event === '-fieldstart' || event === '-fieldend') {
      if (ident.includes('Trick Room')) room = event === '-fieldstart';
      if (ident.includes('Terrain')) terrain = event === '-fieldstart' ? ident : '';
    } else if (event === '-weather') weather = ident;
    else if (event === 'turn') viewTurn = Number(ident);
  }
  return { board, tailwind, veil, room, terrain, weather };
}
function fraction(condition) {
  const [a,b] = condition.split(' ')[0].split('/').map(Number);
  return b ? a / b : 0;
}
function preview(view, actions, random) {
  const enemy = view.side === 'p1' ? 'p2' : 'p1';
  const targets = view.sheets[enemy].map(mega);
  const ratings = view.sheets[view.side].map(s => {
    const mon = mega(s);
    const matchups = targets.map(t => affinity(mon,t) - 0.42 * affinity(t,mon));
    return { mon, matchups, base: matchups.reduce((a,b) => a+b,0)/6 + random() * 0.9,
      lead: Number(['Intimidate','Prankster','Psychic Surge','Grassy Surge'].includes(s.ability)) * 0.3 + random()*0.35 };
  });
  let best = -Infinity, choice;
  for (const action of actions) {
    const four = [...action.slice(5)].map(n => ratings[Number(n)-1]);
    const coverage = targets.reduce((n,_,i) => n + Math.max(...four.map(x=>x.matchups[i])),0) / targets.length;
    const score = four.reduce((n,x)=>n+x.base,0) + coverage + four[0].lead + four[1].lead + random()*0.25;
    if (score > best) { best = score; choice = action; }
  }
  return choice;
}
function makePlayer(seed, style, version = 'v1') {
  const updated = version !== 'v1';
  const random = updated ? pilotRng(seed) : rng(seed);
  return (view, actions) => {
    if (!actions.length) return null;
    if (actions.length === 1) return actions[0];
    if (view.request.teamPreview) return preview(view, actions, random);
    const id = view.side, foe = id === 'p1' ? 'p2' : 'p1';
    const state = field(view), allies = state.board[id], foes = state.board[foe];
    const party = view.request.side.pokemon;
    const cache = [new Map(),new Map()];
    function rate(command, slot) {
      if (cache[slot].has(command)) return cache[slot].get(command);
      const value = evaluate(command,slot) + random() * (style === 'pressure' ? 13 : 9);
      cache[slot].set(command,value);
      return value;
    }
    function evaluate(command, slot) {
      const [verb, which, target] = command.split(' ');
      if (verb === 'pass') return 0;
      if (verb === 'switch') {
        if (updated && !view.request.forceSwitch && (view.request.active[slot].maybeTrapped ||
          foes.some(f => f && (Object.values(species(f.species).abilities).includes('Shadow Tag') ||
            view.sheets[foe].some(s => s.species===f.species && ['Arena Trap','Magnet Pull','Shadow Tag'].includes(s.ability)))))) return -10000;
        const mon = species(party[Number(which)-1].details.split(',')[0]);
        const advantage = foes.reduce((n,t) => t ? n + affinity(mon,species(t.species)) - affinity(species(t.species),mon)*0.6 : n,0);
        return (view.request.forceSwitch ? 15 : -12) + 10 * advantage;
      }
      const own = allies[slot];
      const sheet = view.sheets[id].find(s => s.species === party[slot].details.split(',')[0]) ||
        view.sheets[id].find(s => s.item && dex.items.get(s.item).id === party[slot].item);
      const mon = command.includes(' mega') && sheet ? mega(sheet) : species(own.species);
      const ability = command.includes(' mega') ? Object.values(mon.abilities)[0] : dex.abilities.get(party[slot].ability).name;
      const move = dex.moves.get(view.request.active[slot].moves[Number(which)-1].id);
      if (updated && move.id === 'recharge') return 0;
      const tactical = style === 'control';
      if (version === 'v3' && (move.id === 'auroraveil' || move.id === 'encore')) {
        if (dex.items.get(party[slot].item).isChoice) return -50;
        if (move.id === 'encore') {
          const previous = foes[Number(target)-1]?.lastMove;
          return ['Protect','Spiky Shield','Detect','Wide Guard'].includes(previous) ? (tactical ? 114 : 85) : 0;
        }
        if (state.veil[id] || !['Snowscape','Hail'].includes(state.weather)) return -50;
        const remaining = party.filter(p=>!p.condition.endsWith(' fnt')).length;
        return (tactical ? 53 : 36) + 22 * (remaining - 1);
      }
      if (move.id === 'tailwind') return state.tailwind[id] || state.room ? -20 : tactical ? 105 : 68;
      if (move.id === 'trickroom') {
        const speed = list => list.reduce((n,t) => n + (t ? species(t.species).baseStats.spe : 0),0);
        return (speed(allies) < speed(foes) - 25) !== state.room ? (tactical ? 97 : 58) : -30;
      }
      if (move.id === 'followme') return own.hp > 0.4 && allies[1-slot] && tactical ? 69 : 18;
      if (move.id === 'helpinghand') return allies[1-slot] && tactical ? 63 : 20;
      if (move.id === 'protect') return !dex.items.get(party[slot].item).name.startsWith('Choice') && own.hp < 0.3 && allies[1-slot] ? 52 : 4;
      if (move.id === 'partingshot') return Number(target) > 0 && party.some(p=>!p.active && !p.condition.endsWith(' fnt')) ? 49 : -30;
      const spread = ['allAdjacent','allAdjacentFoes'].includes(move.target);
      const chosen = Number(target);
      if (chosen < 0) return -250;
      const targets = spread ? foes.filter(Boolean) : chosen > 0 ? [foes[chosen-1]].filter(Boolean) : foes.filter(Boolean).slice(0,1);
      let type = move.type;
      if (ability === 'Liquid Voice' && move.flags.sound) type = 'Water';
      if (move.type === 'Normal' && (updated || ability === 'Aerilate') && normalConversion[ability]) type = normalConversion[ability];
      let power = move.basePower;
      if (move.id === 'dragonenergy') power = 150*own.hp;
      if (move.id === 'lastrespects') power = 50 + 50*party.filter(p=>p.condition.endsWith(' fnt')).length;
      if (move.id === 'acrobatics' && !party[slot].item) power = 110;
      if (move.id === 'heavyslam') power = 85;
      if (move.id === 'solarbeam' && state.weather !== 'SunnyDay') power *= 0.45;
      if (move.id === 'fakeout' && view.turn !== 1 && own.joined !== view.turn-1) return -60;
      let score = 0;
      for (const t of targets) {
        const targetMon = species(t.species);
        const grounded = !targetMon.types.includes('Flying') && !Object.values(targetMon.abilities).every(a=>a==='Levitate');
        const targetSheet = view.sheets[foe].find(s=>s.species===t.species);
        let multiplier = factor(type,targetMon);
        if ((type==='Ground' && !grounded) || (type==='Fire' && targetSheet?.ability==='Flash Fire') ||
          (type==='Electric' && targetSheet?.ability==='Lightning Rod')) multiplier = 0;
        if (move.priority>0 && ((state.terrain.includes('Psychic') && grounded) || foes.some(x=>x?.species==='Farigiraf' && view.sheets[foe].some(s=>s.species==='Farigiraf' && s.ability==='Armor Tail')))) multiplier=0;
        const accuracy = move.accuracy===true || ability==='No Guard' || (move.id==='blizzard' && state.weather==='Snowscape') ? 1 : move.accuracy/100;
        score += power * (mon.types.includes(type)?1.5:1) * multiplier * accuracy * (spread && targets.length>1 ? 0.75 : 1) * (1.1 - t.hp*0.15);
        if (move.id==='fakeout' && multiplier) score+=50;
      }
      if (move.target==='allAdjacent' && allies[1-slot]) score -= 55*factor(type,species(allies[1-slot].species));
      if (command.includes(' mega')) score += 21;
      return score;
    }
    let choice, best = -Infinity;
    for (const action of actions) {
      const [a,b] = action.split(', ');
      const score = rate(a,0) + rate(b,1);
      if (score>best) { best=score; choice=action; }
    }
    return choice;
  };
}
module.exports = { makePlayer, mega };
