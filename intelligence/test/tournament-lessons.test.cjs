'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {teams,scenario,turn}=require('./scenario.cjs');
const {createTeamSpace}=require('../team-space.cjs');
const {pairObservedItems}=require('../doubles40/field.cjs');
const {ninetalesMoves}=require('../doubles40/ninetales.cjs');
const {basculegionRole}=require('../basculegion-role.cjs');
const {position,alternatives,responses}=require('../tailwind-study.cjs');
const {restore}=require('../engine.cjs');
const {makePolicy}=require('../policies.cjs');
const {heatranRole}=require('../heatran-role.cjs');

function snowSet(item) {
  return {species:'Ninetales-Alola',ability:'Snow Warning',nature:'Timid',item,
    moves:ninetalesMoves['Light Clay'],evs:{hp:3,def:30,spa:27,spd:1,spe:5},level:50};
}

test('Choice Specs locks a successful Encore until Ninetales switches; Light Clay leaves Blizzard available',()=>{
  for(const item of ['Choice Specs','Light Clay']) {
    const roster=teams();
    roster.p1[0]=snowSet(item);
    const match=scenario('1526','3412',roster);
    const log=turn(match,'move 2 1, move 4','move 1 2, move 4');
    assert.ok(log.some(s=>s.includes('|-start|p2a: Gengar|Encore')),log.join('\n'));
    const canBlizzard=()=>match.legalActions('p1').some(a=>a.startsWith('move 1,'));
    assert.equal(canBlizzard(),item==='Light Clay');
    if(item==='Choice Specs') {
      turn(match,'switch 3, move 4','move 1 2, move 4');
      turn(match,'switch 3, move 4','move 1 2, move 4');
      assert.ok(canBlizzard());
    }
  }
});

test('screen duration counts through the end of snow and the support pilot avoids reapplying it',()=>{
  for (const [item,duration] of [['Light Clay',8],['Never-Melt Ice',5]]) {
    const roster=teams();roster.p1[0]=snowSet(item);
    const match=scenario('1526','3412',roster);
    const start=turn(match,'move 4, move 4','move 4, move 4');
    assert.ok(start.some(s=>s.includes('|-sidestart|p1: p1|move: Aurora Veil')));
    const policy=makePolicy('control-v3','screen');
    const choices=['move 1, move 4','move 4, move 4'];
    assert.equal(policy(match.observe('p1'),choices),choices[0]);
    for(let t=2;t<=duration;t++){
      const log=turn(match,'move 3, move 4','move 4, move 4');
      assert.equal(log.some(s=>s.includes('|-sideend|p1: p1|move: Aurora Veil')),t===duration);
    }
  }
});

test('item-aware proposals select and mutate a complete item/move combination',()=>{
  const base=snowSet('Focus Sash');
  const offense={...base,item:'Choice Specs',moves:ninetalesMoves['Choice Specs']};
  const p={species:base.species,ability:base.ability,attack:'spa',moves:base.moves,items:['Focus Sash','Choice Specs']};
  const linked=pairObservedItems(p,[base,offense],true);
  assert.deepEqual(linked.movesByItem['Choice Specs'],offense.moves);
  const rest=teams().p2.slice(0,5).map(s=>({...s,items:[s.item==='Focus Sash'?'Spell Tag':s.item],attack:s.evs.atk?'atk':'spa'}));
  const space=createTeamSpace([linked,...rest]);
  const [roster]=space.makeField(1,'item-pair-test');
  const slot=roster.findIndex(s=>s.species===base.species);
  const variant=space.mutate(roster,'item','item-pair-test/mutate');
  assert.notEqual(variant[slot].item,roster[slot].item);
  for(const team of [roster,variant]) assert.deepEqual(team[slot].moves,linked.movesByItem[team[slot].item]);
  assert.equal(space.profile({...offense,moves:base.moves}),undefined);
});

test('full-Speed Scarf Basculegion survives both specified priorities over the calculator rolls',()=>{
  const {baseline,candidate}=basculegionRole();
  assert.deepEqual(candidate.evs,{hp:0,atk:20,def:14,spe:32});
  for(const [lead,move] of [['45','Grassy Glide'],['15','Sucker Punch']]) {
    const roster=teams();
    roster.p1[3].item='';
    roster.p1[0]={species:'Kingambit',moves:['Sucker Punch','Protect'],evs:{atk:32},nature:'Adamant',ability:'Defiant',level:50};
    roster.p2[0]={species:'Basculegion',nature:'Jolly',item:'Choice Scarf',ability:'Adaptability',level:50,
      evs:candidate.evs,moves:['Wave Crash','Aqua Jet','Last Respects','Flip Turn']};
    const observed=new Set();
    for(let i=0;i<128;i++){
      const match=scenario(lead+'26','1432',roster,'gen5,'+i.toString(16).padStart(16,'0'));
      const attack=move==='Grassy Glide'?'move 2 1':'move 1 1';
      const log=turn(match,attack+', move 4','move 1 2, move 4','p2');
      if(log.some(s=>s.startsWith('|-crit|p2a:'))) continue;
      const hit=log.find(s=>s.startsWith('|-damage|p2a: Basculegion|'));
      assert.ok(hit,log.join('\n'));
      observed.add(candidate.stats.hp-parseInt(hit.split('|')[3],10));
    }
    assert.deepEqual(observed,new Set(candidate.damage[move]));
    assert.ok(Math.max(...candidate.damage[move])<candidate.stats.hp);
    assert.ok(Math.max(...baseline.damage[move])>=baseline.stats.hp);
  }
});

test('paired turn-four branches start with identical boards and both Protects consume the last Tailwind turn',()=>{
  const match=position('gen5,0000000000000001'), snapshot=match.serialize();
  assert.equal(match.observe('p1').turn,4);
  const fork=restore(snapshot);
  const before=fork.observe('p1').request.side.pokemon.slice(0,2).map(p=>p.condition);
  const log=turn(fork,alternatives.protect,responses.attack);
  assert.ok(log.some(s=>s.includes('|-sideend|p2: p2|move: Tailwind')));
  assert.deepEqual(fork.observe('p1').request.side.pokemon.slice(0,2).map(p=>p.condition),before);
  assert.equal(match.serialize(),snapshot);
  turn(match,alternatives.attack,responses.attack);
  assert.notDeepEqual(fork.serialize(),match.serialize());
});

test('AV Heatran gains the most special attack above Modest Regidrago speed subject to a guaranteed survival',()=>{
  for(const [item,points,min,max] of [
    ['Choice Specs',{hp:11,spa:3,spd:28,spe:24},148,176],
    ['Life Orb',{hp:1,spa:24,spd:17,spe:24},140,166],
    ['Choice Scarf',{hp:2,spa:32,spd:0,spe:32},120,144],
  ]) {
    const {frontier,attacker}=heatranRole({item});
    const best=frontier.filter(s=>s.speed>attacker.unmodifiedSpeed).at(-1);
    assert.deepEqual(best.evs,points);
    assert.deepEqual([best.min,best.max],[min,max]);
    const roster=teams();
    roster.p1[0]={species:'Regidrago',moves:['Earth Power','Dragon Pulse'],evs:{spa:32,spe:32,hp:2},nature:'Modest',ability:"Dragon's Maw",item,level:50};
    roster.p2[4]={...roster.p2[4],item:'Assault Vest',nature:best.nature,evs:points,moves:['Flamethrower','Earth Power','Flash Cannon','Heat Wave']};
    const seen=new Set();
    for(let i=0;i<128;i++) {
      const match=scenario('1526','5432',roster,'gen5,'+i.toString(16).padStart(16,'0'));
      const log=turn(match,'move 1 1, move 4','move 1 2, move 4','p2');
      if(log.some(s=>s.startsWith('|-crit|p2a: Heatran'))) continue;
      const hit=log.find(s=>s.startsWith('|-damage|p2a: Heatran|'));
      assert.ok(hit,log.join('\n'));
      seen.add(best.hp-parseInt(hit.split('|')[3],10));
    }
    assert.equal(Math.min(...seen),min);
    assert.equal(Math.max(...seen),max);
    assert.ok([...seen].every(loss=>loss<best.hp));
  }
});
