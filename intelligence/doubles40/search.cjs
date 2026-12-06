'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { collect, buildField } = require('./field.cjs');
const { battleWorkers } = require('../workers.cjs');
const { createTeamSpace, signature } = require('../team-space.cjs');
const { tally, preferCandidate } = require('../team-evaluation.cjs');
const { kingambitRole } = require('../kingambit-role.cjs');
const { digest } = require('../seeds.cjs');
const { pins } = require('../dependencies.cjs');
const { FORMAT, validateTeam } = require('../engine.cjs');
const legacyItems=process.argv.includes('--historical');
const prefix=legacyItems?'metalab/40/v1':'metalab/40/paired-items/v2', kinds=['member','item','nature','points','joint'];
const out=path.join(__dirname,legacyItems?'../local-results/doubles40-50':'../local-results/doubles40-paired-items');
const id=team=>digest(JSON.stringify(team)).slice(0,20);
function write(name,data) {
  fs.writeFileSync(path.join(out,name+'.json.gz'),zlib.gzipSync(JSON.stringify(data)));
}
function rank(rows, contestants) {
  const tables=new Map(contestants.map(t=>[t,{id:t,W:0,L:0,D:0,failed:0}]));
  for(const row of rows) {
    const score=tally(row.games), total=tables.get(row.a);
    for(const k of ['W','L','D','failed']) total[k]+=score[k];
  }
  return [...tables.values()].sort((a,b)=>a.failed-b.failed || (2*b.W+b.D)-(2*a.W+a.D) || a.id.localeCompare(b.id,'en'));
}
async function run() {
  await collect();
  const field=buildField({legacyItems}), role=kingambitRole(), archive={};
  const save=t=>{ const key=id(t); archive[key]=t; return key; };
  const training=field.training.map(t=>({fast:save(t.fast),bulk:save(t.bulk)}));
  const held=field.evaluation.map(t=>({fast:save(t.fast),bulk:save(t.bulk)}));
  const exclude=new Set([...field.training,...field.evaluation].map(t=>signature(t.fast)));
  const space=createTeamSpace(field.profiles);
  const initial=space.makeField(4096,prefix+'/initial',exclude);
  let anchors=0;
  for(const t of initial) {
    const slot=t.findIndex(s=>s.species==='Kingambit');
    if(slot>=0 && anchors<64 && !t.some(s=>s.species!=='Kingambit' && s.item==='Chople Berry')) {
      t[slot]=structuredClone(role.chosen.set);
      if(validateTeam(t).length) throw Error('Invalid role build');
      anchors++;
    }
  }
  let active=initial.map(save);
  const workers=battleWorkers(12), stages=[], retained=[];
  fs.mkdirSync(out,{recursive:true});
  async function stage(name,jobs) {
    const rows=await workers.execute(jobs.map(j=>({...j,version:'v2'})),archive);
    const all=rows.flatMap(r=>r.games), scores=tally(all);
    stages.push({name,counts:scores,scheduled:all.length});
    write(name,rows);
    if(scores.failed) {
      const bad=rows.flatMap(r=>r.games.filter(g=>g.error).map(g=>({a:r.a,b:r.b,...g})));
      throw Error('Incomplete stage '+name+' ('+bad.length+' failures), first '+JSON.stringify(bad[0]));
    }
    console.log(name,all.length,'games, failures',scores.failed);
    return rows;
  }
  function vsPanel(contestants,opponents,name,pairs) {
    return contestants.flatMap(a=>opponents.map((b,i)=>({a,b,key:prefix+'/'+name+'/'+i,pairs,styleOffset:i%2})));
  }
  try {
    console.log('Registered',active.length,'distinct candidate sixes;',anchors,'Chople role builds');
    write('archive',archive);
    const allTraining=training.flatMap(t=>[t.fast,t.bulk]);
    const screen=[];
    for(let start=0;start<active.length;start+=256) {
      const block=active.slice(start,start+256);
      const jobs=vsPanel(block,[...allTraining,training[0].fast],'screen50',1);
      const rows=await stage('screen-'+String(start/256).padStart(2,'0'),jobs);
      screen.push(...rank(rows,block));
    }
    active=screen.filter(r=>!r.failed).sort((a,b)=>(2*b.W+b.D)-(2*a.W+a.D)||a.id.localeCompare(b.id,'en'))
      .slice(0,256).map(r=>r.id);
    if(active.length!==256) throw Error('Too few eligible screen survivors');
    const reserved=new Set([...exclude,...active.map(i=>signature(archive[i]))]);
    const trials=active.map((key,i)=>{
      const proposal=space.mutate(archive[key],kinds[i%kinds.length],prefix+'/proposal/'+i,reserved);
      reserved.add(signature(proposal));return save(proposal);
    });
    write('archive',archive);
    const tune=await stage('tune',vsPanel([...active,...trials],[...allTraining,training[11].bulk],'tune50',1));
    const scores=new Map(rank(tune,[...active,...trials]).map(r=>[r.id,r]));
    const chosen=active.map((parent,i)=>{
      const variant=trials[i],before=scores.get(parent),after=scores.get(variant);
      const accept=!before.failed && !after.failed && preferCandidate(before,after);
      retained.push({parent,variant,kind:kinds[i%kinds.length],before,after,accept});
      return accept?after:before;
    }).filter(r=>!r.failed).sort((a,b)=>(2*b.W+b.D)-(2*a.W+a.D)||a.id.localeCompare(b.id,'en'));
    active=chosen.slice(0,48).map(r=>r.id);
    const qualify=await stage('qualify',vsPanel(active,training.flatMap(t=>[t.fast,t.bulk]),'qualify',2));
    const finalists=rank(qualify,active).filter(r=>!r.failed).slice(0,12).map(r=>r.id);
    if(finalists.length!==12) throw Error('Too few eligible finalists');
    const leagueJobs=[];
    for(const [i,a] of finalists.entries()) for(let j=i+1;j<12;j++) {
      leagueJobs.push({a,b:finalists[j],key:prefix+'/league/'+i+'/'+j,pairs:6});
    }
    await stage('league',leagueJobs);
    // 12 sheets x two hidden point models x 21 seed pairs (two seats) = 1,008 games per team.
    await stage('holdout',vsPanel(finalists,held.flatMap(t=>[t.fast,t.bulk]),'holdout',21));
    const fn=field.evaluation.map(({fast,bulk,...info})=>({...info,fast:save(fast),bulk:save(bulk)}));
    write('manifest',{version:legacyItems?1:2,format:FORMAT,engine:pins.showdown.revision,prefix,anchors,role,profiles:field.profiles,
      additions:field.additions,sources:field.metadata,skippedSheets:field.skipped,training,held:fn,
      initial:initial.map(id),retained,finalists,stages});
  } finally {await workers.close();}
}
if(require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
