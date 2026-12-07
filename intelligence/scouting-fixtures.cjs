'use strict';
const { teams } = require('./teams.cjs');
const { createBattle } = require('./engine.cjs');
const { digest } = require('./seeds.cjs');

const set = (species, item, ability, nature, evs, moves) => ({ species, item, ability, nature, evs, moves, level: 50 });
const froslass = () => set('Froslass','Froslassite','Snow Cloak','Timid',{hp:32,spe:32,spa:2},['Aurora Veil','Spikes','Shadow Ball','Protect']);
const floette = () => set('Floette-Eternal','Floettite','Flower Veil','Modest',{hp:32,spa:32,spe:2},['Moonblast','Dazzling Gleam','Substitute','Protect']);
const camerupt = () => set('Camerupt','Cameruptite','Magma Armor','Quiet',{hp:32,spa:32,spd:2},['Earth Power','Heat Wave','Ancient Power','Protect']);
const farigiraf = () => set('Farigiraf','Sitrus Berry','Armor Tail','Sassy',{hp:32,spd:32,spa:2},['Trick Room','Psychic','Helping Hand','Protect']);
const rillaboom = () => set('Rillaboom','Assault Vest','Grassy Surge','Adamant',{hp:32,atk:32,spd:2},['U-turn','Fake Out','Wood Hammer','Grassy Glide']);
const primarina = () => set('Primarina','Mystic Water','Liquid Voice','Quiet',{hp:32,spa:32,def:2},['Hyper Voice','Moonblast','Calm Mind','Protect']);
const regieleki = (variant) => set('Regieleki','Life Orb','Transistor','Timid',variant ? {hp:16,spa:32,spe:18} : {hp:2,spa:32,spe:32},['Electroweb','Thunderbolt','Volt Switch','Protect']);
const talonflame = () => set('Talonflame','Life Orb','Gale Wings','Jolly',{hp:2,atk:32,spe:32},['Tailwind','Brave Bird','Flare Blitz','Protect']);
const tatsugiri = () => set('Tatsugiri','Tatsugirinite','Storm Drain','Modest',{hp:2,spa:32,spe:32},['Muddy Water','Draco Meteor','Dragon Pulse','Protect']);
const incineroar = () => set('Incineroar','Sitrus Berry','Intimidate','Careful',{hp:32,spd:32,atk:2},['Fake Out','Flare Blitz','Parting Shot','Protect']);
const espathra = () => set('Espathra','Leftovers','Speed Boost','Bold',{hp:32,def:32,spe:2},['Calm Mind','Stored Power','Dazzling Gleam','Protect']);
const gholdengo = () => set('Gholdengo','Life Orb','Good as Gold','Timid',{hp:2,spa:32,spe:32},['Shadow Ball','Make It Rain','Thunderbolt','Protect']);
const armarouge = () => set('Armarouge','Weakness Policy','Flash Fire','Modest',{hp:32,spa:32,spe:2},['Expanding Force','Armor Cannon','Endure','Protect']);
const indeedee = () => set('Indeedee-F','Psychic Seed','Psychic Surge','Relaxed',{hp:32,def:32,spd:2},['Follow Me','Psychic','Helping Hand','Protect']);
const basculegion = () => set('Basculegion','Mystic Water','Adaptability','Adamant',{hp:2,atk:32,spe:32},['Liquidation','Last Respects','Aqua Jet','Protect']);
const salamence = () => set('Salamence','Salamencite','Intimidate','Timid',{hp:2,spa:32,spe:32},['Hyper Voice','Draco Meteor','Tailwind','Protect']);
const whimsicott = () => set('Whimsicott','Focus Sash','Prankster','Timid',{hp:2,spa:32,spe:32},['Tailwind','Moonblast','Encore','Protect']);
const protect = 'move 4, move 4';
const ids = ['TR-01','TR-02','SPD-01','SPD-02','TGT-01','TGT-02','ROLE-01'];

const positions = {
  'TR-01': [2,3], 'TR-02': [2,3], 'SPD-01': [2,3], 'SPD-02': [2,6],
  'TGT-01': [1,2], 'TGT-02': [1,3], 'ROLE-01': [1,2]
};
const rightPositions = {
  'TR-01': [1,2], 'TR-02': [1,2], 'SPD-01': [1,2], 'SPD-02': [1,3],
  'TGT-01': [1,2], 'TGT-02': [1,2], 'ROLE-01': [5,3]
};
function fixtures(id, variation = 0, heldOut = false) {
  if (!ids.includes(id)) throw Error('Unknown controlled scenario');
  const {p1: left, p2: right} = teams();
  if (id.startsWith('TR')) {
    left[2].moves = ['Close Combat','Fake Out','Taunt','Protect'];
    right[0] = farigiraf();
    right[1] = id === 'TR-01' ? rillaboom() : primarina();
    if (id === 'TR-01') right[2] = camerupt();
    right[5].item = 'Leftovers';
  }
  if (id === 'SPD-01') {
    left[1] = froslass();
    left[2] = regieleki(variation % 2);
    right[0] = talonflame();
    right[1] = tatsugiri();
  }
  if (id === 'SPD-02') {
    left[1] = froslass();
    right[0] = floette();
  }
  if (id === 'TGT-01') {
    left[0] = incineroar();
    left[1] = espathra();
    left[5].item = 'Mental Herb';
    right[0] = whimsicott();
    right[1] = teams().p1[0];
    right[2].item = 'Spell Tag';
  }
  if (id === 'TGT-02') {
    left[0] = gholdengo();
    right[0] = armarouge();
    right[1] = teams().p1[2];
    right[2] = indeedee();
  }
  if (id === 'ROLE-01') {
    left[0] = basculegion();
    left[1] = salamence();
    left[2] = set('Froslass','','Snow Cloak','Timid',{spe:32,spa:32,hp:2},['Spikes','Blizzard','Shadow Ball','Protect']);
  }
  // Development variations change declared points, and the synthetic holdout changes
  // a bench member on both sides. No scouting replay roster is treated as observed SP.
  if (heldOut) {
    left[4] = set('Gengar','Spell Tag','Cursed Body','Timid',{spa:32,spe:32,hp:2},['Shadow Ball','Sludge Bomb','Thunderbolt','Protect']);
    right[5] = set('Whimsicott','Miracle Seed','Prankster','Timid',{spe:32,hp:32,spa:2},['Tailwind','Moonblast','Encore','Protect']);
    if (id === 'TGT-01') right[5] = set('Primarina','Mystic Water','Liquid Voice','Modest',{hp:32,spa:32,spe:2},['Hyper Voice','Moonblast','Energy Ball','Protect']);
  }
  const lp = id === 'ROLE-01' && variation % 2 ? [2,3,1,4] : positions[id];
  const rp = rightPositions[id];
  const bring = leads => [...leads,...[1,2,3,4,5,6].filter(n=>!leads.includes(n))].slice(0,4).join('');
  const preview = id === 'SPD-02' ? ['2634','1345'] : [id === 'TGT-02' ? '1342' : bring(lp),bring(rp)];
  if (heldOut) {
    preview[0] = preview[0].slice(0,3)+'5';
    preview[1] = preview[1].slice(0,3)+'6';
  }
  return { left, right, preview };
}

function position({ id, variation = 0, heldOut = false, swap = false, seedKey }) {
  const {left,right,preview} = fixtures(id,variation,heldOut);
  const a = swap ? 'p2' : 'p1', b = swap ? 'p1' : 'p2';
  const seed = 'gen5,' + digest(seedKey + '/mechanics').slice(0,16);
  const match = createBattle({teams:{[a]:left,[b]:right},seed});
  const step = (first,second) => match.step({[a]:first,[b]:second});
  step('team '+preview[0],'team '+preview[1]);
  if (id === 'TR-02') {
    step(protect,'move 1, move 4');
    for(let i=0;i<4;i++) step(protect,protect);
  }
  if (id === 'ROLE-01' && variation % 2) {
    step('move 4, move 1','move 1 2, move 1 2');
    const replacements = match.legalActions(a);
    const bring = replacements.find(action=>action.includes('switch 3'));
    if (!bring) throw Error('Late Basculegion fixture expected a replacement');
    step(bring,null);
  }
  return { match,a,b,step,seed,preview };
}

const interventions = {
  'TR-01': { arms:{deny:'move 4, move 3 1',pivot:'move 2 2, move 1 2',preserve:protect,
    'allow-pivot':'move 2 1, move 4',priority:'move 2 1, move 2 2'}, replies:{room:'move 1, move 1 1'} },
  'TR-02': { arms:{deny:'move 4, move 3 1',attacker:'move 2 2, move 1 2',preserve:protect}, replies:{reset:'move 1, move 1'} },
  'SPD-01': { arms:{veil:'move 1 mega, move 1',protect:'move 4 mega, move 1',attack:'move 3 1 mega, move 2 1'}, replies:{tailwind:'move 1, move 1 mega',attack:'move 2 1, move 1 mega'} },
  'SPD-02': { arms:{veil:'move 1 mega, move 4',control:'move 2 mega, move 4'}, replies:{hit:'move 1 1 mega, move 4'} },
  'TGT-01': { arms:{setter:'move 1 1, move 1',partner:'move 1 2, move 1',pressure:'move 2 1, move 3'}, replies:{protect:'move 1, move 4',attack:'move 1, move 1 mega'} },
  'TGT-02': { arms:{slot:'move 1 1, move 4',other:'move 1 2, move 4',spread:'move 2, move 4'}, replies:{switch:'switch 3, move 4',stay:protect} },
  'ROLE-01': { arms:{liquidation:'move 1 1, move 4',respects:'move 2 1, move 4',jet:'move 3 1, move 4'}, replies:{shield:'move 4, move 4',stay:'move 1 2, move 1 2'} }
};

module.exports = { ids, fixtures, position, interventions };
