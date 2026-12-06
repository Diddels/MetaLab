'use strict';
const {verifiedRoot}=require('./dependencies.cjs');
verifiedRoot('calc');
const {Generations}=require('./.deps/reference/data');
const {Pokemon,Move,Field,calculate}=require('./.deps/reference/adaptable');
const gen=Generations.get(0);
const field=new Field({gameType:'Doubles'});
const move=new Move(gen,'Earth Power');
const heatran=(nature,evs)=>new Pokemon(gen,'Heatran',{nature,evs,level:50,item:'Assault Vest',ability:'Flash Fire'});

function heatranRole({item='Choice Specs',nature='Modest',spa=32}={}) {
  const attacker=new Pokemon(gen,'Regidrago',{nature,item,level:50,ability:"Dragon's Maw",evs:{spa,spe:32}});
  // For a fixed HP/SpD investment, spend the remaining points on SpA and Speed.
  // HP and Speed do not affect raw Earth Power damage. Read every level-50 stat from the reference engine.
  const bestAtSpeed=new Map();
  for(const alignment of ['Timid','Modest','Calm']) {
    const statTable=Array.from({length:33},(_,n)=>Object.fromEntries(
      ['hp','spd','spa','spe'].map(stat=>[stat,heatran(alignment,{[stat]:n}).rawStats[stat]])));
    for(let spd=0;spd<=32;spd++) {
      const rolls=calculate(gen,attacker,heatran(alignment,{spd}),move,field).damage;
      const min=Math.min(...rolls),max=Math.max(...rolls);
      for(let hp=0;hp<=32;hp++) {
        const health=statTable[hp].hp;
        if(health<=max) continue;
        const budget=66-spd-hp;
        for(let spe=Math.max(0,budget-32);spe<=Math.min(32,budget);spe++) {
          const special=budget-spe, speed=statTable[spe].spe, power=statTable[special].spa;
          const previous=bestAtSpeed.get(speed);
          if(previous && (previous.specialAttack>power || (previous.specialAttack===power &&
            (previous.hp-previous.max>health-max || (previous.hp-previous.max===health-max && previous.hp>=health))))) continue;
          bestAtSpeed.set(speed,{nature:alignment,evs:{hp,spa:special,spd,spe},hp:health,speed,specialAttack:power,min,max});
        }
      }
    }
  }
  let bestPower=-1;
  const frontier=[...bestAtSpeed.values()].sort((a,b)=>b.speed-a.speed).filter(row=>{
    if(row.specialAttack<=bestPower) return false;
    bestPower=row.specialAttack;
    return true;
  });
  return {attacker:{item,nature,spa,specialAttack:attacker.rawStats.spa,unmodifiedSpeed:attacker.rawStats.spe},frontier};
}
module.exports={heatranRole};
if(require.main===module) for(const item of ['Choice Scarf','Life Orb','Choice Specs']) console.log(JSON.stringify(heatranRole({item})));
