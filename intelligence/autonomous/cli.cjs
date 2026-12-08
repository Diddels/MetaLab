'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const { Store, hash }=require('./store.cjs');
const { Pool }=require('./simulator.cjs');
const { configuration,pinsForRun,benchmark,alternatives,evaluation,result }=require('./research.cjs');

const STAGES=['benchmark','pilot','pilot-eval','scale','final'];
const ALLOWED=['db','seed','profiles','scouting','archive','decision-limit','stage','workers','checkpoint','seconds',
  'max-games','min-free-mb','max-rss-mb','stop-file','out'];
function options(args){
  if(args.length%2)throw Error('Options require --name value');
  const parsed={};
  for(let i=0;i<args.length;i+=2){
    const key=args[i].slice(2);
    if(!args[i].startsWith('--')||!ALLOWED.includes(key)||key in parsed||args[i+1].startsWith('--'))throw Error('Invalid option '+args[i]);
    parsed[key]=args[i+1];
  }
  if(!parsed.db)throw Error('Pass --db <local SQLite checkpoint>');
  return parsed;
}
function integer(options,key,fallback,min,max){
  if(!(key in options))return fallback;
  const n=Number(options[key]);
  if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid --'+key);
  return n;
}
function init(opts){
  if(fs.existsSync(opts.db))throw Error('Campaign file already exists');
  const {config,sealed}=configuration({seed:opts.seed??'metalab-exploration-001',profiles:opts.profiles,scouting:opts.scouting,
    archive:opts.archive,decisionLimit:integer(opts,'decision-limit',192,24,512)});
  fs.mkdirSync(path.dirname(path.resolve(opts.db)),{recursive:true});
  fs.closeSync(fs.openSync(opts.db,'wx'));
  const store=new Store(opts.db);
  try{
    store.transaction(()=>{
      store.save('config',config);store.save('sealed-pilot',sealed.pilot);store.save('sealed-final',sealed.final);
    });
    store.register(benchmark(config),config);
  }finally{store.close();}
  console.log(JSON.stringify({campaign:config.id,db:path.resolve(opts.db),benchAttemptsRegistered:1000,reference:config.pins}));
}
function summarize(store, stage, allowProtected){
  if(stage==='final'&&!allowProtected)return [];
  return store.experiments(stage,true).map(e=>({id:e.id,round:e.round,category:e.category,track:e.track,
    candidate:hash(e.config.candidate),reference:hash(e.config.reference),decision:e.decision,finding:e.finding}));
}
function status(store,config,details){
  const gates={A:store.meta('gate-a')??null,B:store.meta('gate-b')??null,C:store.meta('gate-c')??null,D:store.meta('gate-d')??null};
  const usage=store.usage();
  const aggregate=Object.fromEntries(Object.entries(config.budgets).map(([category,cap])=>{
    const rows=usage.filter(row=>row.category===category);
    const visible=category==='independent-validation'&&!gates.D?[]:['W','L','D','F','U'];
    const total=Object.fromEntries(['registered','attempted','unstarted','leased','retries',...visible]
      .map(k=>[k,rows.reduce((n,r)=>n+(r[k]??0),0)]));
    return [category,{cap,...total,remaining:cap-total.attempted}];
  }));
  const attempts=usage.reduce((n,row)=>n+row.attempted,0);
  const resource=store.db.prepare('SELECT * FROM resource_runs ORDER BY seq').all().map(row=>({...row,metrics:JSON.parse(row.metrics)}));
  const experiments=store.db.prepare(`SELECT stage,track,count(*) registered,count(finding) findings,
    sum(json_extract(finding,'$.status')='promising') promising
    FROM experiments GROUP BY stage,track ORDER BY stage,track`).all();
  const result={id:config.id,seed:config.seed,attempts,remaining:200000-attempts,gates,category:aggregate,
    stages:usage.map(row=>stageHidden(row,gates)),experiments,resource,sealedCommitments:config.panels.commitments};
  if(details)result.findings=Object.fromEntries(STAGES.map(stage=>[stage,summarize(store,stage,!!gates.D)]));
  return result;
}
function stageHidden(row,gates){
  if(row.stage!=='final'||gates.D)return row;
  const {W,L,D,F,U,...progress}=row;
  return progress;
}
function finish(store,stage){
  // Protected results are only summarized by the execution process after all jobs in the stage finish.
  if(stage==='final' && store.db.prepare(`SELECT count(*) n FROM games JOIN experiments ON exp=id
    WHERE stage='final' AND state!='done'`).get().n)return;
  for(const {id} of store.ready(stage)){
    const e=store.db.prepare('SELECT config FROM experiments WHERE id=?').get(id);
    store.finding(id,result(JSON.parse(e.config),store.rows(id),stage==='pilot-eval'||stage==='final'));
  }
}
function progress(store,stage){
  return store.db.prepare(`SELECT count(*) n,coalesce(sum(state='done'),0) done,
    coalesce(sum(json_extract(result,'$.o') IN ('F','U')),0) errors
    FROM games JOIN experiments ON exp=id WHERE stage=?`).get(stage);
}
const devHistory=store=>[...store.experiments('pilot',true),...store.experiments('scale',true)];
function ensureRegistration(store, config, stage){
  const current=progress(store,stage);
  if(current.n!==current.done)return current;
  if(stage==='pilot' && current.n < config.gates.pilotTrain){
    store.register(alternatives(config,store.usage(),stage,current.n/1000+1,1000,devHistory(store)),config);
  }else if(stage==='scale' && current.n < config.gates.scale){
    const size=Math.min(config.gates.explorationBatch,config.gates.scale-current.n);
    store.register(alternatives(config,store.usage(),stage,Math.floor(current.n/config.gates.explorationBatch)+1,size,devHistory(store)),config);
  }else if(stage==='pilot-eval'&&!current.n){
    store.register(evaluation(config,stage,store.meta('sealed-pilot'),store.experiments('pilot',true)),config);
  }else if(stage==='final'&&!current.n){
    store.register(evaluation(config,stage,store.meta('sealed-final'),devHistory(store)),config);
  }
  return progress(store,stage);
}
function allow(store,stage){
  if(stage!=='benchmark'&&!store.meta('gate-a'))throw Error('Gate A is pending');
  if(stage==='pilot-eval' && progress(store,'pilot').done!==9000)throw Error('Complete the adaptive pilot first');
  if(['scale','final'].includes(stage)&&!store.meta('gate-b'))throw Error('Gate B is pending');
  if(stage==='final'&&!store.meta('gate-c'))throw Error('Scale completion must precede protected validation');
}
function cpuRecord(start, peak, processed) {
  const wall=(Date.now()-start.time)/1000;
  const cpu=process.cpuUsage(start.cpu);
  return {wallSeconds:wall,gamesPerSecond:wall?processed/wall:null,cpuSeconds:(cpu.user+cpu.system)/1e6,
    observedPeakRssMb:Math.round(peak/1048576),cpus:os.availableParallelism(),freeMb:Math.round(os.freemem()/1048576)};
}
async function workerProbe(store){
  const e=store.experiments('benchmark')[0];
  const jobs=store.rows(e.id).slice(0,8).map(row=>({uid:row.uid,idx:row.idx,spec:e.config}));
  const run=async n=>{const pool=new Pool(n);try{return await pool.evaluate(jobs);}finally{await pool.close();}};
  const one=await run(1), other=await run(4);
  if(JSON.stringify(one)!==JSON.stringify(other) || one.some(({result})=>['F','U'].includes(result.o)))throw Error('Serial/parallel equivalence failed');
  if(!jobs.every((job,i)=>JSON.stringify(one[i].result)===JSON.stringify(store.rows(e.id)[i].result))) {
    throw Error('Benchmark ledger does not reproduce');
  }
  return {independentFixtureGames:8,executions:16,workers:[1,4],digest:hash(one)};
}
async function passGate(store, config, stage) {
  const p=progress(store,stage);
  const targets={benchmark:1000,pilot:9000,'pilot-eval':1000,scale:169000,final:20000};
  if(p.done!==targets[stage] || p.errors)return;
  if(stage==='benchmark'&&!store.meta('gate-a')){
    const probe=await workerProbe(store);
    store.save('gate-a',{passed:true,probe,attempts:p.done});
  }
  if(stage==='pilot-eval'&&!store.meta('gate-b')){
    const dev=store.experiments('pilot',true), ids=new Set(dev.map(r=>r.id));
    const adapted=dev.filter(r=>r.decision.parent&&ids.has(r.decision.parent)&&
      r.decision.previous&&r.config.candidate);
    if(!['team','battle'].every(track=>adapted.some(r=>r.track===track)))throw Error('Gate B requires result-driven follow-ups in both tracks');
    store.save('gate-b',{passed:true,attempts:p.done+9000,adaptive:adapted.length,
      evidence:adapted.filter(r=>r.config.branch).length,first:adapted[0].id});
  }
  if(stage==='scale'&&!store.meta('gate-c'))store.save('gate-c',{passed:true,attempts:p.done});
  if(stage==='final'&&!store.meta('gate-d'))store.save('gate-d',{completed:true,attempts:p.done,maintainerPromotion:false});
}
async function run(store,config,opts){
  if(hash(pinsForRun())!==hash(config.pins))throw Error('Frozen code or reference differs from campaign registration');
  const stages=opts.stage&&opts.stage!=='auto'?[opts.stage]:STAGES;
  if(stages.some(stage=>!STAGES.includes(stage)))throw Error('Unknown stage');
  const maxGames=integer(opts,'max-games',200000,1,200000);
  const seconds=integer(opts,'seconds',1800,1,86400);
  const minFree=integer(opts,'min-free-mb',768,0,131072);
  const maxRss=integer(opts,'max-rss-mb',4096,128,131072);
  const checkpoints=integer(opts,'checkpoint',100,1,1000);
  const workers=integer(opts,'workers',Math.min(6,os.availableParallelism()),1,Math.min(32,os.availableParallelism()));
  const start=Date.now();
  let processed=0, signal=null, stop=null;
  const stopSignal=name=>{signal=name;};
  process.on('SIGINT',stopSignal);process.on('SIGTERM',stopSignal);
  function stopReason(){
    if(signal)return signal;
    if(opts['stop-file']&&fs.existsSync(opts['stop-file']))return 'stop-file';
    if(processed>=maxGames)return 'invocation-game-budget';
    if(Date.now()-start>=seconds*1000)return 'runtime-limit';
    if(os.freemem()/1048576<minFree)return 'free-memory-floor';
    if(process.memoryUsage.rss()/1048576>maxRss)return 'resident-memory-ceiling';
    return null;
  }
  store.lock();
  try{
    for(const stage of stages){
      stop=stopReason();
      if(stop)break;
      allow(store,stage);
      let pool=null, band=null, metrics=null;
      const close=async()=>{
        if(!pool)return;
        await pool.close();
        store.db.prepare('INSERT INTO resource_runs(stage,band,workers,finished,metrics) VALUES(?,?,?,?,?)')
          .run(stage,band,metrics.workers,metrics.n,JSON.stringify(cpuRecord(metrics,metrics.peak,metrics.n)));
        pool=null;
      };
      try{
        for(;;){
          finish(store,stage);
          const current=progress(store,stage);
          if(current.errors) {stop='qa-stop-'+stage;break;}
          stop=stopReason();
          if(stop)break;
          if(current.n===current.done){
            const last=store.experiments(stage,true).at(-1);
            if(last)console.log(JSON.stringify({checkpoint:stage,round:last.round,complete:current.done}));
            if(ensureRegistration(store,config,stage).n===current.n)break;
          }
          const bandEnd=stage==='benchmark'&&current.done<500?500:1000;
          const desired=stage==='benchmark'?String(current.done<500?2:6):String(workers);
          if(band!==desired||!pool){
            await close();
            band=desired;pool=new Pool(Number(band));metrics={time:Date.now(),cpu:process.cpuUsage(),
              n:0,peak:process.memoryUsage.rss(),workers:Number(band)};
          }
          const size=Math.min(checkpoints,maxGames-processed,stage==='benchmark'?bandEnd-current.done:checkpoints);
          const claimed=store.claim(stage,size);
          if(!claimed.examined)break;
          if(claimed.jobs.length){
            const values=await pool.evaluate(claimed.jobs);
            store.complete(claimed.jobs,values);
            processed+=claimed.jobs.length;
            metrics.n+=claimed.jobs.length;
            metrics.peak=Math.max(metrics.peak,process.memoryUsage.rss());
          }
        }
      }finally{await close();}
      finish(store,stage);
      await passGate(store,config,stage);
      if(stop)break;
    }
  }finally{
    store.unlock();
    process.off('SIGINT',stopSignal);process.off('SIGTERM',stopSignal);
  }
  console.log(JSON.stringify({stopped:stop??'requested-stage-complete',processed, ...status(store,config,false)}));
}
async function main(){
  const [command,...args]=process.argv.slice(2);
  const opts=options(args);
  if(command==='init'){init(opts);return;}
  if(!['run','status','report'].includes(command)||!fs.existsSync(opts.db))throw Error('Expected existing campaign and run, status or report');
  const store=new Store(opts.db);
  try{
    const config=store.meta('config');
    if(!config)throw Error('Campaign has no registration');
    if(command==='run')await run(store,config,opts);
    else {
      const value=JSON.stringify(status(store,config,command==='report'),null,command==='report'?2:0)+'\n';
      if(opts.out)fs.writeFileSync(opts.out,value,{flag:'wx'});
      else process.stdout.write(value);
    }
  }finally{store.close();}
}
if(require.main===module)main().catch(error=>{console.error(error.stack);process.exitCode=1;});

module.exports={progress,status};
