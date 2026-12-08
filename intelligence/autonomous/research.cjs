'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { validateTeam, FORMAT } = require('../engine.cjs');
const { verifiedRoot, pins } = require('../dependencies.cjs');
const { rng } = require('../seeds.cjs');
const { createTeamSpace } = require('../team-space.cjs');
const { pool: defaultProfiles } = require('../top20/pool.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'),'dist/sim'));
const { hash, OUTCOMES } = require('./store.cjs');
const dex=Dex.mod('champions');
const STATS=['hp','atk','def','spa','spd','spe'];
const BASE='control-v3';
const FIXED={base:BASE};
const CAPS={'self-play':40000, 'unconventional-teams':35000, 'risky-decisions':30000, 'alternative-actions':25000,
  'build-optimization':25000, 'anti-meta':15000, 'recovery':10000, 'independent-validation':20000};
const PILOT_RESERVE={'self-play':500,'build-optimization':500};
const TEAM_CATEGORIES=['unconventional-teams','build-optimization','anti-meta'];
const BUNDLES=['heatran-hybrid-speed','two-mega-setup','baxcalibur-eleki'];
const EXTRA_MOVES=['Protect','Taunt','Encore','Icy Wind','Tailwind','Trick Room','Knock Off','Helping Hand','Thunder Wave','Rock Tomb','Will-O-Wisp'];
const pick=(list,rand)=>list[Math.floor(rand()*list.length)];
const clone=structuredClone;
const composition=team=>team.map(set=>dex.species.get(set.species).baseSpecies).sort().join('/');
const bucket=team=>Number.parseInt(hash(composition(team)).slice(0,8),16)%10;
const phase=team=>bucket(team)<2?'final':bucket(team)===2?'pilot':'train';
const arm=(team, policy=FIXED)=>({team, policy});
const sourceFiles=['engine.cjs','policies.cjs','tactical-policy.cjs','team-space.cjs','seeds.cjs','teams.cjs','pins.json',
  'autonomous/cli.cjs','autonomous/research.cjs','autonomous/simulator.cjs','autonomous/store.cjs'];
function pinsForRun(){
  const hashes=Object.fromEntries(sourceFiles.map(file=>[file,hash(fs.readFileSync(path.join(__dirname,'..',file),'utf8').replace(/\r\n/g,'\n'))]));
  return {format:FORMAT,showdown:pins.showdown.revision,calc:pins.calc.revision,hashes,
    battleReference:BASE,teamReference:'createTeamSpace.makeField'};
}

function assertLegal(team){
  const errors=validateTeam(team);
  if(errors.length)throw Error('Illegal registered roster: '+errors.join('; '));
}
function packages(file) {
  if(!file)return [];
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  return BUNDLES.map(id=>{
    const group=data.groups.find(g=>g.id===id);
    if(!group || JSON.stringify(data.statOrder)!==JSON.stringify(STATS))throw Error('Missing complete scouting bundle '+id);
    const team=group.sets.map(set=>{
      if(!set.points?.every(Number.isInteger) || set.points.length!==6)throw Error('Scouting spread is missing');
      return {species:set.species,item:set.item,ability:set.ability,nature:set.nature,level:50,
        moves:set.moves,evs:Object.fromEntries(STATS.map((stat,i)=>[stat,set.points[i]])),...(set.gender?{gender:set.gender}:{})};
    });
    assertLegal(team);
    return {id,team,provenance:'user-supplied verified screenshot bundle'};
  });
}
function configuration(options){
  const profiles=options.profiles?JSON.parse(fs.readFileSync(options.profiles,'utf8')):defaultProfiles;
  const seeds=packages(options.scouting);
  const historic=options.archive?Object.values(JSON.parse(zlib.gunzipSync(fs.readFileSync(options.archive)))):[];
  const archive=new Set(historic.map(composition));
  seeds.forEach(bundle=>archive.add(composition(bundle.team)));
  const field=createTeamSpace(profiles).makeField(140,options.seed+'/panels');
  const development=field.filter(team=>phase(team)==='train');
  const take=(name,n)=>field.filter(team=>phase(team)===name && !archive.has(composition(team))).slice(0,n);
  const pilot=take('pilot',8), final=take('final',12);
  const train=development.slice(0,20);
  const founders=development.slice(20,50);
  if(pilot.length!==8||final.length!==12||founders.length!==30)throw Error('Insufficient disjoint panel rosters; choose a different seed');
  const all=[...train,...founders,...pilot,...final].map(composition);
  if(new Set(all).size!==all.length)throw Error('Duplicate base-species composition across registrations');
  const sealed={pilot,final};
  const config={schema:1,seed:options.seed,registeredBase:options.base ?? '786bbb020a68912ec0554e2bc7b9a06d7b713a61',pins:pinsForRun(),
    budgets:CAPS,panels:{train,founders,commitments:{pilot:hash(pilot),final:hash(final)}},
    input:{kind:'synthetic opponent panels',profileScope:options.profiles?'existing local corrected profiles':'bundled profiles',
      scoutingScope:'private user-supplied data for local research',historicalExcluded:historic.length},
    profiles,bundles:seeds,decisionLimit:options.decisionLimit??192,
    gates:{benchmark:1000,benchmarkBands:[2,6],pilotTrain:9000,pilotEval:1000,scale:169000,final:20000,
      explorationBatch:10000,exclusiveValidation:true,finalSelection:'best promising comparison per track from development only',
      finalAllocation:{team:10000,battle:10000}}};
  return {config:{...config,id:hash(config)},sealed};
}

function compare(stage,round,category,track,spec,decision){
  return {stage,round,category,track,spec,decision:{...decision,
    expected:'increase conservative matched win rate while retaining matchup coverage',
    source:stage==='benchmark'?'preregistered synthetic throughput fixtures':'pinned individual synthetic M-D games'}};
}
function benchmark(config){
  return config.gates.benchmarkBands.map((workers,i)=>compare('benchmark',0,'self-play','battle',{
    band:String(workers),games:500,seedKey:config.seed+'/benchmark/'+i,
    reference:arm(config.panels.founders[0]),candidate:arm(config.panels.founders[0],{base:'pressure-v3'}),
    opponents:config.panels.train.slice(0,8).map((team,n)=>arm(team,{base:n%2?BASE:'pressure-v3'})),
    decisionLimit:config.decisionLimit
  },{reason:'balanced independent throughput seed band',workers}));
}
function adjustPolicy(parent, category, rand, serial){
  const initial={attack:30,ally:24,guard:20,switch:15,speed:14,risk:3,change:13};
  const weights={...(parent?.config.candidate.policy.weights??initial)};
  const choices={recovery:['guard','switch'], 'risky-decisions':['risk','change','attack'],
    'alternative-actions':['change','attack','speed'],'self-play':['ally','attack','speed','change']};
  const key=pick(choices[category]??choices['self-play'],rand);
  const up=!parent || parent.finding.delta<0 ? rand()>0.45 : true;
  weights[key]=Math.max(0,Math.min(60,weights[key]+(up?1:-1)*(2+serial%7+Math.floor(rand()*8))));
  return {base:BASE,weights,mutation:key};
}
function mutateTeam(parent, donors, category, rand) {
  const modes=category==='unconventional-teams'?['member','member','move','member']:
    ['item-package','points','nature','move','ability','member','preview'];
  for(let trial=0;trial<100;trial++){
    const team=clone(parent), index=Math.floor(rand()*6), set=team[index], mut=pick(modes,rand);
    const source=pick(donors,rand);
    if(mut==='member')team[index]=clone(pick(source,rand));
    if(mut==='item-package'){
      const variant=source.find(s=>s.species===set.species && s.item!==set.item);
      if(!variant)continue;
      team[index]=clone(variant);
    }
    if(mut==='nature')set.nature=pick(['Adamant','Jolly','Timid','Modest','Quiet','Brave','Calm','Careful','Bold','Impish'],rand);
    if(mut==='ability')set.ability=pick(Object.values(dex.species.get(set.species).abilities),rand);
    if(mut==='points'){
      const from=pick(STATS.filter(stat=>(set.evs[stat]??0)>0),rand);
      const to=pick(STATS.filter(stat=>stat!==from&&(set.evs[stat]??0)<32),rand);
      const change=Math.min(set.evs[from]??0,32-(set.evs[to]??0),1+Math.floor(rand()*12));
      if(!change)continue;
      set.evs[from]-=change;set.evs[to]=(set.evs[to]??0)+change;
    }
    if(mut==='move'){
      const alternatives=[...EXTRA_MOVES,...source.flatMap(s=>s.moves)].filter(move=>!set.moves.includes(move));
      set.moves[Math.floor(rand()*4)]=pick(alternatives,rand);
    }
    if(phase(team)!=='train'||validateTeam(team).length)continue;
    if(mut!=='preview'&&hash(team)===hash(parent))continue;
    let preview;
    if(mut==='preview'){
      const slots=[1,2,3,4,5,6];
      preview='team '+Array.from({length:4},()=>slots.splice(Math.floor(rand()*slots.length),1)[0]).join('');
    }
    return {team,policy:preview?{base:BASE,preview}:FIXED,mutation:mut,slot:index};
  }
  throw Error('Could not generate legal novel team mutation');
}
function chooseParent(history,track,serial){
  const options=history.filter(row=>row.track===track && !row.config.branch && !row.finding.Warnings);
  if(!options.length)return null;
  const latest=Math.max(...options.map(row=>row.seq));
  const recent=options.filter(row=>row.seq>=latest-24);
  recent.sort((a,b)=>serial%3===0 ? a.finding.delta-b.finding.delta || a.seq-b.seq :
    b.finding.delta-a.finding.delta || a.seq-b.seq);
  return recent[serial%Math.min(4,recent.length)];
}
function countsLeft(config, usage, reservePilot){
  const room={...config.budgets};
  for(const row of usage)room[row.category]-=row.registered;
  delete room['independent-validation'];
  if(reservePilot)for(const [cat,n] of Object.entries(PILOT_RESERVE))room[cat]-=n;
  return room;
}
function alternatives(config, usage, stage, round, number, history){
  const room=countsLeft(config,usage,stage==='pilot');
  const key=config.seed+'/'+stage+'/'+round;
  const rand=rng(key);
  const prior=new Set(history.map(row=>row.id));
  const seen=new Set(prior);
  const list=[];
  for(let position=0;position<number/100;position++){
    const cats=Object.keys(room).filter(cat=>room[cat]>=100);
    if(!cats.length)throw Error('No remaining exploration category budget');
    // Reserve breadth early in each round, then spend in proportion to remaining category capacity.
    const category=position<cats.length?cats[position]:cats.sort((a,b)=>room[b]-room[a]||a.localeCompare(b))[0];
    room[category]-=100;
    const serial=round*100+position;
    const track=TEAM_CATEGORIES.includes(category)?'team':'battle';
    const parent=chooseParent(history,track,serial);
    const weak=parent?.finding.opponents[0];
    const scout=config.bundles.length?config.bundles[serial%config.bundles.length]:null;
    let registered;
    for(let trial=0;trial<30 && !registered;trial++){
      const bank=config.panels;
      let reference=arm(bank.founders[(serial+trial)%bank.founders.length]);
      let candidate,selected,branch,mutation,sourceBundle=null;
      const useBranch=category==='alternative-actions' && parent?.finding.example && trial===0;
      if(useBranch){
        const evidence=parent.finding.example;
        const previous=parent.config.candidate;
        reference=arm(previous.team,previous.policy);
        candidate=reference;
        selected=[parent.config.opponents[evidence.opponent]];
        branch={preview:evidence.preview,original:evidence.original,alternate:evidence.alternate,reply:evidence.reply};
        mutation='opening-counterfactual';
      }else{
        const challenge=weak?parent.config.opponents[weak.index]:null;
        const other=arm(pick(bank.train,rand),{base:serial%2?BASE:'pressure-v3'});
        const exploratory=arm(pick(bank.train,rand),{base:BASE,
          weights:{attack:26,ally:16,guard:12,switch:18,speed:14,risk:serial%5*4,change:8}});
        selected=[challenge??other,other,exploratory];
        if(track==='team'){
          const useParent=parent && serial%4<2;
          const startingBundle=!useParent && serial%4!==0 ? scout : null;
          const starting=useParent ? parent.config.candidate.team : startingBundle?.team??reference.team;
          sourceBundle=startingBundle?.id??null;
          const variant=mutateTeam(starting,[...bank.train,...bank.founders,...config.bundles.map(x=>x.team)],category,rand);
          mutation=variant.mutation;
          candidate=arm(variant.team,variant.policy);
        }else{
          if(parent)reference=arm(parent.config.candidate.team);
          const next=adjustPolicy(parent,category,rand,serial+trial);
          mutation=next.mutation;
          candidate=arm(reference.team,{base:next.base,weights:next.weights});
        }
      }
      const spec={games:100,reference,candidate,opponents:selected,decisionLimit:config.decisionLimit,
        traceSamples:track==='battle'?8:0,...(branch?{branch}:{})};
      const id=hash([config.id,category,track,spec]);
      if(seen.has(id))continue;
      seen.add(id);
      registered=compare(stage,round,category,track,{...spec,seedKey:key+'/'+position},
        {parent:parent?.id??null,reason:parent?'result-ranked parent and vulnerable opponent challenge':'minimum initial exploration coverage',
          sourceBundle,mutation,
          previous:parent?{delta:parent.finding.delta,status:parent.finding.status,worst:weak??null}:null,
          ...(branch?{hindsight:true,assumptions:'fixed preview and alternating saved/policy reply, fresh mechanic seeds'}:{})});
    }
    if(!registered)throw Error('Duplicate avoidance exhausted');
    list.push(registered);
  }
  return list;
}

function best(history, track, requirePromising=false){
  return history.filter(row=>row.track===track && !row.config.branch && !row.finding.Warnings &&
    (!requirePromising||row.finding.status==='promising')).sort((a,b)=>b.finding.delta-a.finding.delta||a.seq-b.seq)[0];
}
function evaluation(config, stage, bank, history) {
  if(hash(bank)!==config.panels.commitments[stage==='final'?'final':'pilot'])throw Error('Sealed panel digest differs');
  const allocations=stage==='final'?config.gates.finalAllocation:{battle:500,team:500};
  return ['battle','team'].map(track=>{
    const selected=best(history,track,stage==='final');
    if(!selected)throw Error('No eligible experimental candidate for '+track);
    return compare(stage,0,stage==='final'?'independent-validation':track==='battle'?'self-play':'build-optimization',track,{
      games:allocations[track],seedKey:config.seed+'/'+stage+'/'+track,
      reference:selected.config.reference,candidate:selected.config.candidate,
      opponents:bank.map((team,i)=>arm(team,{base:i%2?BASE:'pressure-v3'})),
      decisionLimit:config.decisionLimit
    },{parent:selected.id,reason:'frozen candidate rule applied to development comparisons only',sealed:true});
  });
}
function result(spec, rows, unsealed){
  const arms=[Object.fromEntries(OUTCOMES.map(o=>[o,0])),Object.fromEntries(OUTCOMES.map(o=>[o,0]))];
  const differences=spec.opponents.map(()=>({n:0,delta:0}));
  let example=null;
  const reasons={};
  for(let i=0;i<rows.length;i++){
    const {idx,result}=rows[i], arm=idx%2;
    arms[arm][result.o]++;
    if(result.reason)reasons[result.reason]=(reasons[result.reason]??0)+1;
    if(arm){
      const opponent=differences[Math.floor(idx/4)%spec.opponents.length];
      opponent.n++;
      opponent.delta+=Number(result.o==='W')-Number(rows[i-1].result.o==='W');
      if(result.o==='L'&&result.example && (!example || result.example.signals.ownFaints>example.signals.ownFaints))example=result.example;
    }
  }
  const opponents=differences.map((r,index)=>({index,n:r.n,delta:r.n?r.delta/r.n:0})).filter(r=>r.n)
    .sort((a,b)=>a.delta-b.delta||a.index-b.index);
  const rand=rng(spec.seedKey+'/interval');
  const samples=Array.from({length:600},()=>opponents.reduce(sum=>sum+pick(opponents,rand).delta,0)/opponents.length).sort((a,b)=>a-b);
  const delta=(arms[1].W-arms[0].W)/(rows.length/2);
  const Warnings=arms.reduce((total,t)=>total+t.F+t.U,0);
  const status=unsealed?'independently evaluated':Warnings?'rejected':delta>=0.08&&opponents[0].delta>-0.25?'promising':'rejected';
  return {status,delta,opponents,interval95:[samples[15],samples[585]],arms:arms.map(t=>({...t,
    completedWinRate:t.W/Math.max(1,t.W+t.L+t.D), allAttemptWinRate:t.W/(rows.length/2)})),
    Warnings,reasons,example,trace:hash(rows.map(row=>[row.uid,row.result.trace,row.result.o]))};
}

module.exports={BASE,CAPS,configuration,pinsForRun,benchmark,alternatives,evaluation,result,phase,composition,best};
