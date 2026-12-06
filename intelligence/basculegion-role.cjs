'use strict';
const { verifiedRoot } = require('./dependencies.cjs');
verifiedRoot('calc');
const { Generations } = require('./.deps/reference/data');
const { Pokemon, Move, Field, calculate } = require('./.deps/reference/adaptable');
const gen = Generations.get(0);
const field = new Field({gameType:'Doubles',terrain:'Grassy'});
const threats = [
  ['Kingambit','Defiant','Sucker Punch'],
  ['Rillaboom','Grassy Surge','Grassy Glide'],
].map(([species,ability,move])=>({
  attacker:new Pokemon(gen,species,{level:50,nature:'Adamant',ability,evs:{atk:32}}), move:new Move(gen,move),
}));

function measure(evs) {
  const defender=new Pokemon(gen,'Basculegion',{level:50,nature:'Jolly',item:'Choice Scarf',ability:'Adaptability',evs});
  return {evs,stats:defender.rawStats,damage:Object.fromEntries(threats.map(({attacker,move})=>
    [move.name,calculate(gen,attacker,defender,move,field).damage]))};
}
function basculegionRole() {
  // At maximum Speed, allocate the remaining 34 points to HP, Defense and Attack.
  // Maximize Attack among survivors, then HP to also help against special damage.
  const baseline=measure({hp:2,atk:32,def:0,spe:32});
  for(let atk=32;atk>=0;atk--) for(let hp=Math.min(32,34-atk);hp>=0;hp--) {
    const def=34-atk-hp;
    if(def>32) continue;
    const candidate=measure({hp,atk,def,spe:32});
    if(Object.values(candidate.damage).every(rolls=>Math.max(...rolls)<candidate.stats.hp)) return {baseline,candidate};
  }
  throw Error('Survival condition infeasible with maximum Speed');
}
module.exports={basculegionRole};
