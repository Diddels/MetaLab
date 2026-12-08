'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { validateTeam, FORMAT } = require('./engine.cjs');
const { verifiedRoot, pins } = require('./dependencies.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const { createTeamSpace } = require('./team-space.cjs');
const { battleWorkers } = require('./workers.cjs');
const { digest } = require('./seeds.cjs');
const dex = Dex.mod('champions');
const PREFIX = 'team-intelligence-v01/panel-a';
const IDS = ['heatran-hybrid-speed','two-mega-setup','baxcalibur-eleki'];
const CORE = [[0,3,4,5],[0,1,2,3],[0,1,2,4]];
const MODES = [
  [['Tailwind', '6142'], ['Trick Room', '5431']],
  [['Floette setup','1325'],['Tatsugiri setup','2435']],
  [['Early Baxcalibur','1235'],['Reserved Basculegion','2315']],
];
const CAP = 18, SELECT = 6;
const composition = team => team.map(set=>dex.species.get(set.species).baseSpecies).sort().join('/');
const file = (name, value) => fs.writeFileSync(name, JSON.stringify(value)+'\n',{flag:'wx'});
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));

function packageRoster(group, order) {
  const teams=group.sets.map(set=>{
    if (!set.nature || !set.item || !set.ability || set.moves.length!==4 ||
        set.points.length!==6 || !set.points.every(Number.isInteger)) throw Error('Expected a complete verified set');
    return {species:set.species,item:set.item,ability:set.ability,nature:set.nature,level:50,
      evs:Object.fromEntries(order.map((stat,i)=>[stat,set.points[i]])),moves:set.moves,
      ...(set.gender?{gender:set.gender}:{})};
  });
  const errors=validateTeam(teams);
  if(errors.length) throw Error(errors.join(' / '));
  return teams;
}

function guided(packages, profiles, used) {
  const field=createTeamSpace(profiles).makeField(150,PREFIX+'/fillers');
  const results=[];
  for(let i=0;i<IDS.length;i++) {
    const prototype=packages[i];
    let accepted=0;
    for (const [j, pool] of field.entries()) {
      if (accepted>=CAP/IDS.length) break;
      const base = j===0 ? prototype : [...CORE[i].map(index=>prototype[index])];
      const team = [...base];
      for (const set of pool) {
        if (team.length===6) break;
        if (team.some(member=>member.item===set.item ||
          dex.species.get(member.species).baseSpecies===dex.species.get(set.species).baseSpecies)) continue;
        if (dex.items.get(set.item).megaStone && team.filter(member=>dex.items.get(member.item).megaStone).length===2) continue;
        team.push(set);
      }
      if(team.length!==6 || used.has(composition(team)) || validateTeam(team).length) continue;
      used.add(composition(team));
      const options=MODES[i].flatMap(([name,selection])=>{
        const placed=[...selection].map(n=>team.indexOf(prototype[Number(n)-1])+1);
        for(let slot=1;slot<=6;slot++) if(placed.includes(0)&&!placed.includes(slot)) placed[placed.indexOf(0)]=slot;
        return [{name,selection:placed.join('')}];
      });
      results.push({team,source:IDS[i],options});
      accepted++;
    }
    if(accepted!==CAP/IDS.length) throw Error('Insufficient distinct legal guided rosters for '+IDS[i]);
  }
  return results;
}

function freeze(profiles, screenshots, historical) {
  const packages=IDS.map(id=>packageRoster(screenshots.groups.find(group=>group.id===id),screenshots.statOrder));
  const banned=new Set(Object.values(historical).map(composition));
  const space=createTeamSpace(profiles);
  const rosterSpace=space.makeField(48,PREFIX+'/opponents');
  const opponents=[];
  const reserved=new Set(packages.map(composition));
  for(const team of rosterSpace) {
    const key=composition(team);
    if(banned.has(key)||reserved.has(key))continue;
    reserved.add(key);opponents.push(team);
    if(opponents.length===14)break;
  }
  if(opponents.length!==14)throw Error('Insufficient disjoint synthetic opponents');
  packages.forEach(team=>reserved.delete(composition(team)));
  const baseline=space.makeField(CAP,PREFIX+'/baseline').map(team=>({team,source:'profile-generator',options:[]}));
  if(baseline.some(entry=>reserved.has(composition(entry.team))))throw Error('Baseline overlapped synthetic opponents');
  baseline.forEach(entry=>reserved.add(composition(entry.team)));
  const experimental=guided(packages,profiles,reserved);
  return {version:1,format:FORMAT,engine:pins.showdown.revision,
    origin:'synthetic opponent panel',baseline,experimental,screen:opponents.slice(0,6),holdout:opponents.slice(6),
    hashes:Object.fromEntries(['engine.cjs','policies.cjs','tactical-policy.cjs','battle-runner.cjs',
      'team-space.cjs','team-intelligence-v01.cjs'].map(file=>[file,digest(fs.readFileSync(path.join(__dirname,file),'utf8').replace(/\r\n/g,'\n'))])),
    screenPairs:4,holdoutPairs:8,pilotVersion:'v3'};
}

const tally = games => Object.fromEntries(['W','L','D','F','U'].map(o=>[o,games.filter(g=>
  g.error ? o=== (/Unsupported/.test(g.error)?'U':'F') : o===g.outcome).length]));
const rank = (rows, prefix) => Array.from({length:CAP},(_,i)=>{
  const games=rows.filter(row=>row.a===prefix+i).flatMap(row=>row.games);
  return {id:prefix+i,...tally(games)};
}).sort((a,b)=>(a.F+a.U)-(b.F+b.U)||(2*b.W+b.D)-(2*a.W+a.D)||a.id.localeCompare(b.id,'en'));

function summarize(rows) {
  const arms = rows.map(arm=>tally(arm.flatMap(row=>row.games)));
  const opponents=[...new Set(rows[0].map(row=>row.b))];
  const means=opponents.map(opp=>{
    const scores=rows.map(arm=>arm.filter(row=>row.b===opp).flatMap(row=>row.games));
    const rate=games=>games.filter(g=>g.outcome==='W').length/games.length;
    return (rate(scores[1])-rate(scores[0]))*100;
  });
  let state=9811;
  const values=Array.from({length:2000},()=>means.reduce(sum=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return sum+means[Math.floor(state/2**32*means.length)];
  },0)/means.length).sort((a,b)=>a-b);
  return {arms,pp:means.reduce((a,b)=>a+b,0)/means.length,interval95:[values[50],values[1950]],byOpponent:means};
}

async function evaluate(reg, output) {
  if(reg.engine!==pins.showdown.revision || Object.entries(reg.hashes).some(([file,hash])=>
      hash!==digest(fs.readFileSync(path.join(__dirname,file),'utf8').replace(/\r\n/g,'\n')))) throw Error('Frozen code differs');
  const archive={};
  const register=(list,label)=>list.map((team,i)=>{const id=label+i;archive[id]=team;return id;});
  const arms=[register(reg.baseline.map(entry=>entry.team),'b'),register(reg.experimental.map(entry=>entry.team),'e')];
  const first=register(reg.screen,'screen'), second=register(reg.holdout,'holdout');
  const jobs = (a,b,stage,pairs) => a.flatMap(x=>b.map((y,i)=>({
    a:x,b:y,key:PREFIX+'/'+stage+'/'+i,pairs,styleOffset:i%2,version:reg.pilotVersion,
  })));
  const work=battleWorkers(6);
  try{
    const screened=[];
    for(const list of arms)screened.push(await work.execute(jobs(list,first,'screen',reg.screenPairs),archive));
    const finalists=screened.map((rows,i)=>rank(rows,i===0?'b':'e').slice(0,SELECT));
    if(finalists.flat().some(row=>row.F||row.U))throw Error('Incomplete screen finalist');
    const held=[];
    for(const ranked of finalists)held.push(await work.execute(jobs(ranked.map(row=>row.id),second,'holdout',reg.holdoutPairs),archive));
    const result={registration:digest(JSON.stringify(reg)),screen:summarize(screened),holdout:summarize(held),finalists,
      finalistResults:finalists.map((arm,i)=>arm.map(row=>({id:row.id,...tally(held[i].filter(game=>game.a===row.id).flatMap(game=>game.games))}))),
      screened,held};
    file(output,result);
    console.log(JSON.stringify({registration:result.registration,screen:result.screen,holdout:result.holdout,
      finalists:result.finalists,finalistResults:result.finalistResults}));
  }finally{await work.close();}
}

if(require.main===module){
  const [mode,first,second,third,fourth]=process.argv.slice(2);
  if(mode==='freeze'){
    const profiles=read(first), screenshots=read(second);
    const historical=JSON.parse(zlib.gunzipSync(fs.readFileSync(third)));
    file(fourth,freeze(profiles,screenshots,historical));
  }else if(mode==='run') evaluate(read(first),second).catch(e=>{console.error(e.message);process.exitCode=1;});
  else throw Error('Use freeze or run with explicit paths');
}

module.exports={composition,packageRoster,guided,freeze};
