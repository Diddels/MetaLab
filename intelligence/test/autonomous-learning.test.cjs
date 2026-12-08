'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const { Store,hash }=require('../autonomous/store.cjs');
const { configuration,phase,composition,alternatives,result }=require('../autonomous/research.cjs');
const { policy,game,Pool }=require('../autonomous/simulator.cjs');
const { teams }=require('./scenario.cjs');
const { createBattle }=require('../engine.cjs');

const config={id:'fixture',budgets:{'self-play':8}};
const base={base:'control-v3'};
function specification(){
  const {p1,p2}=teams();
  return {games:4,reference:{team:p1,policy:base},candidate:{team:p1,policy:{base:'pressure-v3'}},
    opponents:[{team:p2,policy:base}],seedKey:'fixture',decisionLimit:192};
}

test('budget, duplicate registrations, leases and resumed writes are atomic', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'metalab-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'campaign.db');
  const first=new Store(file);
  const exp={stage:'benchmark',round:0,track:'battle',category:'self-play',spec:specification(),decision:{reason:'fixture'}};
  first.register([exp],config);
  assert.throws(()=>first.register([{...exp,spec:{...exp.spec,seedKey:'only-seed-changed'}}],config),/UNIQUE/);
  assert.throws(()=>first.register([{...exp,spec:{...exp.spec,games:8}}],config),/budget/);
  first.lock();
  const abandoned=first.claim('benchmark',2);
  const second=new Store(file);
  assert.throws(()=>second.lock(),/live process/);
  second.close();
  first.unlock();
  first.close();
  const resumed=new Store(file);
  resumed.lock();
  try{
    const fresh=resumed.claim('benchmark',4);
    assert.deepEqual(fresh.jobs.slice(0,2).map(j=>j.uid),abandoned.jobs.map(j=>j.uid));
    const returned=fresh.jobs.map(j=>({uid:j.uid,result:game(j)}));
    assert.throws(()=>resumed.complete(fresh.jobs,returned.toReversed()),/Mismatched/);
    resumed.complete(fresh.jobs,returned);
    assert.throws(()=>resumed.complete(fresh.jobs,returned),/already committed/);
    assert.deepEqual(resumed.usage().map(r=>[r.attempted,r.retries,r.unstarted,r.leased]),[[4,2,0,0]]);
  }finally{resumed.unlock();resumed.close();}
});

test('isolated worker counts produce identical per-game results and traces',async()=>{
  const spec=specification();
  const jobs=Array.from({length:4},(_,idx)=>({uid:hash(idx),idx,spec}));
  const evaluate=async n=>{const pool=new Pool(n);try{return await pool.evaluate(jobs);}finally{await pool.close();}};
  const serial=await evaluate(1), parallel=await evaluate(2);
  assert.deepEqual(serial,parallel);
  assert.ok(serial.every(({result})=>['W','L','D'].includes(result.o)));
});

test('experimental policy sees the same choices after private opponent point changes',()=>{
  const first=teams(), second=structuredClone(first);
  second.p2[2].evs={hp:32,spa:32,spe:2};
  const seed='gen5,0000000000000001';
  const matches=[first,second].map(teams=>createBattle({teams,seed}));
  for(const match of matches)match.step({p1:'team 1234',p2:'team 3456'});
  const actions=matches.map(match=>match.legalActions('p1'));
  const views=matches.map(match=>match.observe('p1'));
  assert.deepEqual(views[0],views[1]);
  const experiment={base:'control-v3',weights:{attack:30,ally:24,guard:20,switch:15,speed:14,risk:3,change:13}};
  assert.deepEqual(policy(experiment,'pilot')(views[0],actions[0]),policy(experiment,'pilot')(views[1],actions[1]));
});

test('private panels are composition-disjoint and decisions reuse persisted opponent outcomes',()=>{
  const {config,sealed}=configuration({seed:'tests-autonomous'});
  const dev=[...config.panels.train,...config.panels.founders];
  assert.ok(dev.every(t=>phase(t)==='train'));
  assert.ok(sealed.pilot.every(t=>phase(t)==='pilot'));
  assert.ok(sealed.final.every(t=>phase(t)==='final'));
  const all=[...dev,...sealed.pilot,...sealed.final].map(composition);
  assert.equal(new Set(all).size,all.length);
  assert.equal(hash(sealed.final),config.panels.commitments.final);
  assert.equal(config.panels.final,undefined);
  const start=alternatives(config,[],'pilot',1,1000,[]);
  const hist=start.map(({spec,track,category},i)=>({
    id:'parent-'+i,seq:i+1,track,category,config:spec,
    finding:{delta:-0.1,status:'rejected',opponents:[{index:1,delta:-0.25}],Warnings:0}
  }));
  const next=alternatives(config,[],'pilot',2,1000,hist);
  assert.ok(next.every(row=>row.decision.parent&&row.decision.previous.delta===-0.1));
  assert.deepEqual(next,alternatives(config,[],'pilot',2,1000,hist));
  for(const {track,spec} of next){
    if(track==='battle')assert.deepEqual(spec.reference.team,spec.candidate.team);
    else assert.equal(spec.candidate.policy.base,spec.reference.policy.base);
  }
});

test('team decisions attribute the actual starting scouting bundle',()=>{
  const {config}=configuration({seed:'tests-autonomous'});
  config.bundles=[{id:'scouting-fixture',team:config.panels.train[0]}];
  const initial=alternatives(config,[],'pilot',1,1000,[]);
  const history=initial.map(({spec,track,category},index)=>({
    id:'parent-'+index,seq:index+1,track,category,config:spec,
    finding:{delta:-0.1,status:'rejected',opponents:[{index:1,delta:-0.25}],Warnings:0}
  }));
  const followUps=alternatives(config,[],'scale',1,10000,history);
  const checked=new Set();
  for(const [rows,hasParent] of [[initial,false],[followUps,true]]){
    rows.forEach(({track,decision},position)=>{
      if(track!=='team')return;
      const slot=position%4;
      const useBundle=hasParent ? slot>=2 : slot!==0;
      assert.equal(Boolean(decision.parent),hasParent);
      assert.equal(decision.sourceBundle,useBundle?'scouting-fixture':null);
      checked.add(JSON.stringify([hasParent,useBundle]));
    });
  }
  assert.equal(checked.size,4);
});

test('failed and unsupported attempts count against the all-attempt rate',()=>{
  const spec=specification();
  const rows=['L','W','F','U'].map((o,idx)=>({idx,uid:String(idx),result:{o}}));
  const info=result(spec,rows,false);
  assert.equal(info.arms[1].completedWinRate,1);
  assert.equal(info.arms[1].allAttemptWinRate,.5);
  assert.equal(info.Warnings,2);
  assert.equal(info.status,'rejected');
});
