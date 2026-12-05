'use strict';
const { verifiedRoot } = require('./dependencies.cjs');
const { Generations } = require('./.deps/reference/data');
const { Pokemon, Move, Field, calculate } = require('./.deps/reference/adaptable');
const { winner } = require('./fixtures/top20-benchmarks.json');
verifiedRoot('calc');
const gen = Generations.get(0);
const doubles = new Field({ gameType: 'Doubles' });
function rolls(attacker, defender, move) {
  return calculate(gen, attacker, defender, new Move(gen, move), doubles).damage;
}
function threat(nature, stage) {
  return new Pokemon(gen, 'Sneasler', { nature, level:50, evs:{atk:32}, ability:'Unburden',
    item:'White Herb', boosts:{atk:stage} });
}
function measure(set) {
  const mon = new Pokemon(gen, 'Kingambit', set);
  const hits = [];
  for (const nature of ['Jolly','Adamant']) for (const stage of [0,1]) {
    const damage = rolls(threat(nature,stage),mon,'Close Combat');
    hits.push({nature, stage, min: Math.min(...damage), max: Math.max(...damage),
      survive:damage.filter(n=>n<mon.rawStats.hp).length, total:damage.length});
  }
  const attacks = [
    ['Sucker Punch','Gholdengo','Good as Gold'], ['Iron Head','Floette-Mega','Fairy Aura']
  ].map(([move,species,ability])=>{
    const target = new Pokemon(gen,species,{nature:'Modest',ability,evs:{hp:32},level:50});
    const damage = rolls(mon,target,move);
    return {move,species,targetHP:target.rawStats.hp,min:Math.min(...damage),max:Math.max(...damage)};
  });
  return {set,stats:mon.rawStats,hits,attacks};
}
function kingambitRole() {
  const original = winner.find(s=>s.species==='Kingambit');
  const template = {...original, nature:'Adamant',item:'Chople Berry'};
  const foe = threat('Adamant',0);
  let best;
  // Speed stays neutral and uninvested. At a fixed HP/Def pair, Attack and then SpD receive the rest.
  for (let hp=0;hp<=32;hp++) for(let def=0;def<=32;def++) {
    const atk=Math.min(32,66-hp-def), spd=66-hp-def-atk;
    if(spd>32) continue;
    const set={...template,evs:{hp,atk,def,spa:0,spd,spe:0}};
    const mon=new Pokemon(gen,'Kingambit',set);
    if(Math.max(...rolls(foe,mon,'Close Combat'))>=mon.rawStats.hp) continue;
    if(!best || atk>best.evs.atk || (atk===best.evs.atk && hp>best.evs.hp) ||
      (atk===best.evs.atk && hp===best.evs.hp && spd>best.evs.spd)) best=set;
  }
  if(!best) throw Error('Survival condition infeasible');
  return { objective:'Survive every noncritical unboosted max-Attack Adamant Sneasler Close Combat from full HP with Chople; maximize Attack, then HP, then SpD within neutral-Speed Adamant builds.',
    assumptions:'Level 50 at full HP. Sneasler holds White Herb. Partners, screens, terrain and weather supply no damage modifiers. Sucker Punch assumes an attacking target and available priority.',
    chosen:measure(best), maximumPhysicalBulk:measure({...template,nature:'Impish',evs:{hp:32,def:32,atk:2}}) };
}
module.exports={kingambitRole};
