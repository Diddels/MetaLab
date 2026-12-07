'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { pins } = require('./dependencies.cjs');
const { restore } = require('./engine.cjs');
const { makePolicy } = require('./policies.cjs');
const { digest } = require('./seeds.cjs');
const { BASELINE, FEATURES, makeBoardAwareness } = require('./board-awareness.cjs');
const { ids, fixtures, position, interventions } = require('./scouting-fixtures.cjs');

const LIMIT = 192;
const OPPONENTS = ['control-v3','pressure-v3'];
const REGISTERED = ['partner','position','speed','denial','combined','holdout','interventions','baseline-repeat'];
const BASELINE_FILES = ['engine.cjs','policies.cjs','tactical-policy.cjs','seeds.cjs','battle-runner.cjs'];
const count = (rows, key) => rows.filter(row=>row.outcome===key).length;
const difference = (candidate,baseline) => Number(candidate.outcome==='W')-Number(baseline.outcome==='W');

function plan(mode) {
  if (!REGISTERED.includes(mode)) throw Error('Unknown registered experiment');
  if (mode==='interventions') {
    return ids.flatMap((id,index)=>Object.entries(interventions[id].arms).flatMap(([arm,action])=>
      Object.entries(interventions[id].replies).flatMap(([reply,response])=>
        Array.from({length:8},(_,sample)=>{
          const variation = id==='ROLE-01'||id==='SPD-01' ? Math.floor(sample/2)%2 : 0;
          const choice = id==='ROLE-01'&&variation ? action.split(', ').reverse().join(', ') : action;
          return {id,arm,action:choice,reply,response,variation,
            seedKey:'scouting-v01/interventions/'+id+'/'+sample,opponent:OPPONENTS[(sample+index)%2],swap:sample%2===1};
        }))));
  }
  const heldOut = mode==='holdout';
  const prefix = 'scouting-v01/'+(heldOut?'heldout':'development');
  const features = mode==='baseline-repeat' ? [] : ['combined','holdout'].includes(mode) ? FEATURES : [mode];
  const starts = mode==='baseline-repeat' ? 28 : 250;
  return Array.from({length:starts},(_,index)=>[false,true].map(swap=>({
    id:ids[index%ids.length], seedKey:prefix+'/'+index, heldOut, swap, variation:Math.floor(index/ids.length)%2,
    opponent:OPPONENTS[Math.floor(index/ids.length)%2], features
  }))).flat();
}

function classify(error) {
  const reason = error.message.split('\n')[0];
  return {outcome:/Unsupported Showdown|Unsupported .* request/.test(reason)?'U':'F',reason};
}

function signals(events, id, firstTurnEnd) {
  const lines = events.slice(0,firstTurnEnd);
  const own = line=>line.split('|')[2]?.startsWith(id);
  const targetFoe = id==='p1'?'p2':'p1';
  return {
    roomStarts:events.filter(line=>line.startsWith('|-fieldstart|move: Trick Room')).length,
    openingRoom:lines.some(line=>line.startsWith('|-fieldstart|move: Trick Room')),
    openingVeil:lines.some(line=>own(line)&&line.includes('|move: Aurora Veil')),
    openingOwnFaints:lines.filter(line=>line.startsWith('|faint|'+id)).length,
    openingFoeFaints:lines.filter(line=>line.startsWith('|faint|'+targetFoe)).length,
    openingDamageEvents:lines.filter(line=>line.startsWith('|-damage|')).length,
    openingOwnMoves:lines.filter(line=>line.startsWith('|move|'+id)).length,
    protectedTargets:lines.filter(line=>line.includes('|move: Protect')&&line.startsWith('|-activate|')).length
  };
}

function play(spec, saved, a, b, label) {
  const match = restore(saved);
  if (match.serialize()!==saved) throw Error('Restored checkpoint serialization differs');
  const seedA = spec.seedKey+'/tested', seedB = spec.seedKey+'/opponent';
  const candidate = label==='candidate';
  const own = candidate ? makeBoardAwareness(seedA,spec.features) : makePolicy(BASELINE,seedA);
  const opponent = makePolicy(spec.opponent,seedB);
  let decisions = 0, first = null;
  let openingEnd = null;
  const startView = match.observe(a);
  const turn = startView.turn;
  const startEvents = startView.events.length;
  while (!match.terminalResult()) {
    if (decisions>=LIMIT) throw Error('Decision cap exceeded');
    const read = id=>[match.observe(id),match.legalActions(id)];
    const [mine, theirs] = [read(a),read(b)];
    const actions = {[a]:own(...mine),[b]:opponent(...theirs)};
    if (!decisions && label==='intervention') {actions[a]=spec.action;actions[b]=spec.response;}
    if (!decisions) first = [actions[a],actions[b]];
    if (label==='intervention' && spec.id==='TR-01' && decisions===1 && !mine[1].length) {
      actions[b]=theirs[1].find(action=>action.split(', ').includes('switch 3'))??actions[b];
    }
    match.step(actions);
    decisions++;
    const next = match.observe(a);
    if (openingEnd===null && (next.turn>turn || match.terminalResult())) {
      const advance = next.events.findIndex((line,index)=>index>=startEvents && line==='|turn|'+(turn+1));
      openingEnd=advance<0 ? next.events.length-startEvents : advance-startEvents;
    }
  }
  const result = match.terminalResult();
  const events = match.observe(a).events.slice(startEvents);
  return {
    outcome:result.winner===null?'D':result.winner===a?'W':'L', turns:result.turns, decisions, first, seedA, seedB,
    trace:digest(JSON.stringify([match.serialize(),events])), signals:signals(events,a,openingEnd??events.length)
  };
}

function attempt(spec) {
  let saved, a, b, seed, preview;
  const labels = spec.action?['intervention']:['baseline','candidate'];
  const output = { spec, checkpoint:null, mechanicsSeed:null, preview:null };
  try { const started = position(spec); ({a,b,seed,preview}=started); saved=started.match.serialize(); }
  catch(error) {
    for(const label of labels) output[label]=classify(error);
    return output;
  }
  Object.assign(output,{checkpoint:digest(saved),mechanicsSeed:seed,preview});
  for(const label of labels) {
    try { output[label]=play(spec,saved,a,b,label); }
    catch(error) { output[label]=classify(error); }
  }
  return output;
}

const tally = rows => Object.fromEntries(['W','L','D','F','U'].map(key=>[key,count(rows,key)]));
function armSummary(rows) {
  const totals = tally(rows), completed = totals.W+totals.L+totals.D;
  return { attempts:rows.length,completed,...totals,
    completedWinRate:completed?totals.W/completed:null,allAttemptWinRate:totals.W/rows.length };
}
function paired(rows) {
  const average = rows.reduce((sum,row)=>sum+difference(row.candidate,row.baseline),0)/rows.length;
  const bySeed = new Map();
  for(const row of rows) {
    const key=row.spec.seedKey;
    if(!bySeed.has(key))bySeed.set(key,[]);
    bySeed.get(key).push(difference(row.candidate,row.baseline));
  }
  return { difference:average, firstActionsChanged:rows.filter(row=>row.baseline.first &&
      row.candidate.first && row.baseline.first[0]!==row.candidate.first[0]).length,
    pairSeedMeans:[...bySeed.values()].map(pair=>pair.reduce((a,b)=>a+b,0)/pair.length) };
}
function summarize(mode, rows) {
  if(mode==='interventions') {
    const summary={attempts:rows.length, ...tally(rows.map(row=>row.intervention)), paths:{}};
    for(const row of rows) {
      const key=[row.spec.id,row.spec.arm,row.spec.reply].join('/');
      (summary.paths[key]??=[]).push(row.intervention);
    }
    for(const [key, values] of Object.entries(summary.paths)) summary.paths[key]=armSummary(values);
    return summary;
  }
  const group=groupRows=>({
    baseline:armSummary(groupRows.map(row=>row.baseline)),candidate:armSummary(groupRows.map(row=>row.candidate)),
    ...paired(groupRows)
  });
  const grouped=Object.fromEntries(ids.map(id=>[id,group(rows.filter(r=>r.spec.id===id))]));
  const mean = values=>values.reduce((sum,value)=>sum+value,0)/values.length;
  // Resample whole matched seeds within each fixed scenario. This interval addresses
  // seeded variability in this panel, not generalization to tournament rosters.
  const pools=Object.values(grouped).map(item=>item.pairSeedMeans);
  let rng=827013;
  const draw=size=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return Math.floor(rng/2**32*size);};
  const sampled=Array.from({length:2000},()=>pools.reduce((sum,pool)=>{
    let partial=0;
    for(let i=0;i<pool.length;i++)partial+=pool[draw(pool.length)];
    return sum+partial;
  },0)/pools.reduce((sum,pool)=>sum+pool.length,0)).sort((a,b)=>a-b);
  const strip = ({pairSeedMeans,...group})=>group;
  return {...strip(group(rows)),interval95:[sampled[50],sampled[1950]],
    scenarioEqualDifference:mean(Object.values(grouped).map(x=>x.difference)),
    scenarios:Object.fromEntries(Object.entries(grouped).map(([id,value])=>[id,strip(value)])),
    opponents:Object.fromEntries(OPPONENTS.filter(op=>rows.some(row=>row.spec.opponent===op))
      .map(op=>[op,strip(group(rows.filter(row=>row.spec.opponent===op)))]))};
}

function manifest() {
  const hashFiles = files=>Object.fromEntries(files.map(file=>[file,
    digest(fs.readFileSync(path.join(__dirname,file),'utf8').replace(/\r\n/g,'\n'))]));
  const composition = roster=>roster.map(set=>set.species).sort().join('/');
  const signatures = heldOut=>new Set(ids.flatMap(id=>[0,1].flatMap(variation=>{
    const f=fixtures(id,variation,heldOut);
    return [composition(f.left),composition(f.right)];
  })));
  const development=signatures(false), held=signatures(true);
  if([...held].some(key=>development.has(key))) throw Error('Held-out synthetic registration overlaps development');
  return {
    version:1,baseline:BASELINE,opponents:OPPONENTS,engine:pins.showdown.revision,
    hashes:hashFiles([...BASELINE_FILES,'scouting-fixtures.cjs','board-awareness.cjs','scouting-runner.cjs']),
    limit:LIMIT,planDigests:Object.fromEntries(REGISTERED.map(mode=>[mode,digest(JSON.stringify(plan(mode)))])),
    syntheticRosters:{development:development.size,holdout:held.size}
  };
}

async function distribute(rows) {
  const count=Math.min(6,os.availableParallelism(),rows.length);
  const chunks=Array.from({length:count},(_,index)=>rows.map((spec,i)=>({spec,i})).filter(row=>row.i%count===index));
  const out=await Promise.all(chunks.map(chunk=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:chunk});
    worker.on('message',resolve);worker.on('error',reject);worker.on('exit',code=>{if(code)reject(Error('worker '+code));});
  })));
  return out.flat().sort((a,b)=>a.i-b.i).map(row=>row.result);
}

async function main(mode, output) {
  const configuration=manifest();
  if(mode==='register'){console.log(JSON.stringify(configuration,null,2));return;}
  if (!output) throw Error('Expected an explicit new output directory');
  const committed=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/scouting-registration.json'),'utf8'));
  if(JSON.stringify(configuration)!==JSON.stringify(committed))throw Error('Experiment differs from its frozen registration');
  const rows=await distribute(plan(mode));
  if(mode==='baseline-repeat'&&rows.some(row=>JSON.stringify(row.baseline)!==JSON.stringify(row.candidate))) {
    throw Error('A baseline repeat changed the result or trace');
  }
  const summary=summarize(mode,rows);
  const ledger={configuration,mode,summary,rows};
  fs.mkdirSync(output,{recursive:true});
  fs.writeFileSync(path.join(output,mode+'.json'),JSON.stringify(ledger)+'\n',{flag:'wx'});
  console.log(JSON.stringify({mode,digest:digest(JSON.stringify(rows)),summary}));
}

if (!isMainThread) parentPort.postMessage(workerData.map(({spec,i})=>({i,result:attempt(spec)})));
else if(require.main===module) main(process.argv[2],process.argv[3]).catch(error=>{console.error(error.message);process.exitCode=1;});

module.exports = { plan, attempt, summarize, manifest };
