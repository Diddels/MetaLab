'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { Worker } = require('node:worker_threads');
const { FORMAT } = require('../engine.cjs');
const { pins } = require('../dependencies.cjs');
const { makeField, mutate, signature, digest } = require('./pool.cjs');

const prefix = 'metalab/top20/v1';
const mutations = ['member','item','nature','points','joint','member','item','nature','points','joint'];
const teamID = t => digest(JSON.stringify(t)).slice(0,16);
function record(games) {
  const out = { W:0,L:0,D:0,failed:0 };
  for (const g of games) {
    if(g.error) out.failed++;
    else out[g.outcome]++;
  }
  return out;
}
// Dispatch independent, preassigned jobs. Completion order cannot affect seeds or decisions.
async function run() {
  const workers = Array.from({length:Math.min(6,require('node:os').availableParallelism())},
    () => new Worker(path.join(__dirname,'battle.cjs')));
  const archive = {}, series = [], screen = [], finalists = [], initial = makeField(12,prefix+'/initial');
  const save = team => { const id=teamID(team); archive[id]=team; return id; };
  const training = makeField(8,prefix+'/training',new Set(initial.map(signature)));
  const originals = initial.map(save), trainingIDs = training.map(save);
  let current = [...originals];
  const out = path.join(__dirname,'../local-results');
  fs.mkdirSync(out,{recursive:true});
  async function execute(jobs) {
    let next=0;
    const results=Array(jobs.length);
    await Promise.all(workers.map(async worker=>{
      while(next<jobs.length) {
        const i=next++,job=jobs[i];
        const games=await new Promise((resolve,reject)=>{
          const onError=e=>{ worker.off('message',onMessage); reject(e); };
          const onMessage=data=>{ worker.off('error',onError); resolve(data); };
          worker.once('error',onError);
          worker.once('message',onMessage);
          worker.postMessage({...job,a:archive[job.a],b:archive[job.b]});
        });
        results[i]={...job,games};
      }
    }));
    series.push(...results);
    const bad=results.flatMap(s=>s.games.filter(g=>g.error).map(g=>({a:s.a,b:s.b,...g})));
    if(bad.length) {
      fs.writeFileSync(path.join(out,'top20-failures.json'),JSON.stringify({archive,bad},null,2));
      throw Error(bad.length+' failed games: '+JSON.stringify(bad[0]));
    }
    return results;
  }
  try {
    for(let round=0;round<mutations.length;round++) {
      const kind=mutations[round], jobs=[], proposed=[];
      const excluded=new Set([...current.map(id=>signature(archive[id])),...training.map(signature)]);
      for(let i=0;i<current.length;i++) {
        const trial=mutate(archive[current[i]],kind,prefix+'/proposal/'+round+'/'+i,excluded);
        proposed.push(save(trial));
        excluded.add(signature(trial));
        for(let bench=0;bench<4;bench++) {
          const opponent=trainingIDs[(round+i+bench*3)%training.length];
          const key=prefix+'/screen/'+round+'/'+i+'/'+bench;
          for(const a of [current[i],proposed[i]]) jobs.push({phase:'screen',a,b:opponent,key,pairs:2});
        }
      }
      const result=await execute(jobs);
      const next=current.map((parent,i)=>{
        const stats=id=>record(result.filter(s=>s.a===id && s.key.startsWith(prefix+'/screen/'+round+'/'+i+'/')).flatMap(s=>s.games));
        const before=stats(parent),after=stats(proposed[i]);
        const accept=after.W+after.D/2>before.W+before.D/2;
        screen.push({line:i+1,round:round+1,kind,parent,proposal:proposed[i],before,after,accept});
        return accept?proposed[i]:parent;
      });
      console.log('Search round',round+1,kind,'accepted',next.filter((v,i)=>v!==current[i]).length);
      current=next;
    }
    const jobs=[];
    for(let i=0;i<12;i++) for(let j=i+1;j<12;j++) {
      jobs.push({phase:'league',a:current[i],b:current[j],key:prefix+'/league/'+i+'/'+j,pairs:6});
    }
    const league=await execute(jobs);
    for(let i=0;i<12;i++) {
      const id=current[i], scores={W:0,L:0,D:0}, opponents={};
      const brings=Array(6).fill(0);
      for(const row of league.filter(s=>s.a===id || s.b===id)) {
        const asA=row.a===id, opponent=asA?row.b:row.a;
        const counts=record(row.games);
        const normalized=asA?{W:counts.W,L:counts.L,D:counts.D}:{W:counts.L,L:counts.W,D:counts.D};
        opponents[current.indexOf(opponent)+1]=normalized;
        for(const k of ['W','L','D']) scores[k]+=normalized[k];
        for(const g of row.games) for(const n of g.brought[asA?0:1]) brings[Number(n)-1]++;
      }
      finalists.push({line:i+1,id,original:originals[i],...scores,opponents,brings});
    }
    finalists.sort((a,b)=>(b.W+b.D/2)-(a.W+a.D/2)||a.line-b.line);
    console.log('League leaders',finalists.slice(0,2).map(f=>[f.line,f.W,f.L]));
    const targets={winner:finalists[0].id,runnerUp:finalists[1].id,original:finalists[0].original};
    const held=makeField(12,prefix+'/holdout',new Set(Object.values(archive).map(signature))).map(save);
    const holdJobs=[];
    for(const id of new Set(Object.values(targets))) for(const [i,b] of held.entries()) {
      holdJobs.push({phase:'holdout',a:id,b,key:prefix+'/holdout-games/'+i,pairs:42});
    }
    const heldSeries=await execute(holdJobs);
    const holdout={};
    for(const [label,id] of Object.entries(targets)) {
      const rows=heldSeries.filter(s=>s.a===id);
      holdout[label]={id,...record(rows.flatMap(s=>s.games)),byOpponent:rows.map(s=>record(s.games))};
    }
    const checks=await execute([league[0],heldSeries[0]].map(({games,...job})=>({...job,phase:'repeat',pairs:1})));
    for(const [i,base] of [league[0],heldSeries[0]].entries()) {
      require('node:assert/strict').deepEqual(checks[i].games,base.games.slice(0,2));
    }
    const ledger={version:1,format:FORMAT,engine:pins.showdown.revision,prefix,archive,originals,trainingIDs,held,
      screen,finalists,holdout,series};
    fs.writeFileSync(path.join(out,'top20-ledger.json.gz'),zlib.gzipSync(JSON.stringify(ledger)));
    console.log('Held-out records',Object.fromEntries(Object.entries(holdout).map(([k,v])=>[k,[v.W,v.L,v.D]])));
  } finally { await Promise.all(workers.map(w=>w.terminate())); }
}
if(require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={record,teamID};
