'use strict';
// Research-only rules: inspect selected, catalogue-recognized capabilities.
// Never infer that a move succeeds, a boost is active or a matchup is won.
const intel=require('../site/team-intelligence.js');
const VIDEO='https://www.youtube.com/watch?v=YGUr0kP3Wjc';
const rules=Object.freeze({
 defense:{id:'K001-01',title:'Defense as offense',time:'00:14–01:18',checks:['Body Press damage at different Defense stages','Seed activation and consumption','Incoming special damage and Ghost immunity']},
 fakeout:{id:'K001-05',title:'Potential setup window',time:'01:11–01:18',checks:['Entry timing and target flinch eligibility','Opposing partner damage','Priority blocking and Protect']},
 tailwind:{id:'K001-08',title:'Speed support for HP-dependent offense',time:'04:52–05:37',checks:['Actual speed order and Trick Room','Damage at current HP','Immunity and spread damage']},
 priority:{id:'K001-17',title:'Priority protection for HP-dependent attacks',time:'10:43–11:15',checks:['Protection active on field','Grounding for Psychic Terrain','Opposing normal-priority attacks']},
 mega:{id:'K001-06',title:'Mega allocation trade-off',time:'01:18–02:07',checks:['Only one Mega evolution per battle','Compare actual regular and Mega builds','Assess alternate four-Pokémon selections']}
});
function analyseStrategy(team,api,format='Doubles'){
 if(format!=='Doubles')return {status:'unsupported-format',release:'research-only',candidates:[]};
 const a=intel.analyse(team,api,format);
 // No signals from unknown form or invalid item / Mega configuration.
 const members=a.members.filter(m=>m.f&&m.itemOK&&(!m.f.stone||m.mega));
 const has=(m,n)=>m.moves.some(x=>x.name===n);
 const ability=(m,n)=>m.ability===n||m.mega===n;
 const out=[];
 function add(rule,slots,evidence,limitations){
  out.push({...rules[rule],source:VIDEO,classification:'strategic-candidate',verification:'pending-battle-validation',
   slots:[...new Set(slots)].sort((x,y)=>x-y),evidence,limitations});
 }
 for(const m of members){
  if(has(m,'Body Press')&&has(m,'Iron Defense')){
   const terrain=members.filter(x=>x.i!==m.i&&(ability(x,'Grassy Surge')||has(x,'Grassy Terrain')));
   const seeded=m.p.item==='Grassy Seed'&&terrain.length>0;
   add('defense',[m.i,...(seeded?terrain.map(x=>x.i):[])],['Body Press','Iron Defense',...(seeded?['Grassy Seed','Separate terrain setter']:[])],
    ['Defense stages must actually be active','No survival or KO guarantee','Special damage, boost removal and immunity can counter the plan']);
  }
  if(m.has('setup')){
   const support=members.filter(x=>x.i!==m.i&&has(x,'Fake Out'));
   if(support.length)add('fakeout',[m.i,...support.map(x=>x.i)],['Selected setup move',support.length+' separate Fake Out user(s)'],['One potential target per Fake Out','No guaranteed safe turn','Supporters need not all be selected']);
  }
  const hpMoves=m.moves.filter(x=>['Eruption','Water Spout','Dragon Energy'].includes(x.name));
  if(!hpMoves.length)continue;
  const wind=members.filter(x=>x.i!==m.i&&has(x,'Tailwind'));
  if(wind.length)add('tailwind',[m.i,...wind.map(x=>x.i)],[...hpMoves.map(x=>x.name),'Tailwind on separate teammate'],['Actual HP and speed order unknown','Tailwind must be active']);
  // Only unconditional priority-blocking ability candidates; Psychic Terrain
  // has grounding requirements and is deliberately deferred.
  const protect=members.filter(x=>x.i!==m.i&&['Queenly Majesty','Armor Tail','Dazzling'].some(n=>ability(x,n)));
  if(protect.length)add('priority',[m.i,...protect.map(x=>x.i)],[...hpMoves.map(x=>x.name),'Separate priority-blocking ability'],['Ability must be active','Does not block ordinary attacks']);
 }
 const megas=members.filter(m=>m.f.stone&&m.mega);
 if(megas.length>=2)add('mega',megas.map(m=>m.i),['Multiple compatible Mega builds'],['Select at most one Mega per battle','Multiple Mega Stones are not automatically a flaw','No preferred Mega without matchup evidence']);
 return {status:'ok',release:'research-only',candidates:out,notes:'Team-sheet patterns only; no battle-state simulation, recommendation or automatic edits.'};
}
module.exports={analyseStrategy};
