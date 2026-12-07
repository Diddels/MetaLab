'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads');
const { createBattle, restore } = require('./engine.cjs');
const { makePolicy } = require('./policies.cjs');
const { digest } = require('./seeds.cjs');
const { pins } = require('./dependencies.cjs');
const { fixtures, ids } = require('./scouting-fixtures.cjs');
const { makeV02, modes } = require('./board-awareness-v02.cjs');

const BASELINE = 'control-v3';
const OPPONENTS = ['control-v3', 'pressure-v3'];
const IDS = [...ids.filter(id => id !== 'TR-02'), 'POSITION', 'RESET'];
const LIMIT = 192;
const set = (species,item,ability,nature,evs,moves) => ({species,item,ability,nature,evs,moves,level:50});
const signature = team => team.map(member => member.species).sort().join('/');

function fixture(id, variation) {
  const f = fixtures(ids.includes(id) ? id : 'TGT-01', variation);
  f.left[5] = set('Sylveon','Fairy Feather','Pixilate','Modest',{hp:32,spa:32,def:2},['Hyper Voice','Quick Attack','Yawn','Protect']);
  f.right[4] = set('Milotic','Sitrus Berry','Competitive','Modest',{hp:32,spa:32,def:2},['Scald','Icy Wind','Ice Beam','Protect']);
  if (!f.preview[0].slice(0,3).includes('6')) f.preview[0] = f.preview[0].slice(0,3)+'6';
  if (!f.preview[1].slice(0,3).includes('5')) f.preview[1] = f.preview[1].slice(0,3)+'5';
  if (id === 'POSITION' || id === 'RESET') {
    f.left[0] = set('Farigiraf','Sitrus Berry','Armor Tail','Calm',{hp:32,spd:32,def:2},['Trick Room','Psychic','Helping Hand','Protect']);
    f.left[1] = set('Garchomp','Soft Sand','Rough Skin','Jolly',{atk:32,spe:32,hp:2},['Earthquake','Dragon Claw','Rock Slide','Protect']);
    f.left[2] = set('Primarina','Mystic Water','Liquid Voice','Quiet',{hp:32,spa:32,def:2},['Hyper Voice','Moonblast','Calm Mind','Protect']);
    f.left[3] = set('Rillaboom','Assault Vest','Grassy Surge','Adamant',{hp:32,atk:32,spd:2},['Fake Out','Wood Hammer','Grassy Glide','U-turn']);
    f.right[0] = set('Raichu','Focus Sash','Lightning Rod','Timid',{spe:32,spa:32,hp:2},['Thunderbolt','Volt Switch','Fake Out','Protect']);
    f.right[1] = set('Sceptile','Miracle Seed','Overgrow','Timid',{spe:32,spa:32,hp:2},['Energy Ball','Dragon Pulse','Focus Blast','Protect']);
    f.right[2] = set('Kingambit','Black Glasses','Defiant','Adamant',{atk:32,hp:32,def:2},['Kowtow Cleave','Iron Head','Sucker Punch','Protect']);
    f.preview = [id === 'POSITION' ? '1236' : '1326','1253'];
  }
  // Avoid an existing Sitrus Berry on the right in patterns with a defensive setter.
  if (f.right.some((mon,i)=>i!==4 && mon.item === f.right[4].item)) f.right[4].item = 'Shell Bell';
  return f;
}

function plan() {
  return Array.from({length:250}, (_, i) => [false,true].map(swap => ({
    id:IDS[i % IDS.length], variation:Math.floor(i / IDS.length) % 2, swap,
    opponent:OPPONENTS[Math.floor(i / IDS.length) % 2], key:'scouting-v02/panel-a-aligned/'+i,
  }))).flat();
}

function register() {
  const historical = new Set(ids.flatMap(id=>[false,true].flatMap(held=>[0,1].flatMap(v=>{
    const f=fixtures(id,v,held); return [signature(f.left),signature(f.right)];
  }))));
  const panel = IDS.flatMap(id=>[0,1].map(variation=>({ id, variation, ...fixture(id,variation) })));
  if (panel.some(f=>[f.left,f.right].some(team=>historical.has(signature(team))))) throw Error('Composition overlaps v0.1');
  const files = ['engine.cjs','policies.cjs','tactical-policy.cjs','board-awareness.cjs',
    'board-awareness-v02.cjs','scouting-fixtures.cjs','scouting-v02-runner.cjs','seeds.cjs'];
  return { version:2, engine:pins.showdown.revision, baseline:BASELINE, opponents:OPPONENTS, modes, limit:LIMIT,
    panel, plan:plan(), hashes:Object.fromEntries(files.map(file=>[file,digest(fs.readFileSync(path.join(__dirname,file),'utf8').replace(/\r\n/g,'\n'))])) };
}

function start(spec) {
  const f = fixture(spec.id,spec.variation);
  const a=spec.swap?'p2':'p1', b=spec.swap?'p1':'p2';
  const seed='gen5,'+digest(spec.key+'/mechanics').slice(0,16);
  const match=createBattle({teams:{[a]:f.left,[b]:f.right},seed});
  const step = (x,y)=>match.step({[a]:x,[b]:y});
  step('team '+f.preview[0], 'team '+f.preview[1]);
  if (spec.id === 'POSITION' || spec.id === 'RESET') {
    step('move 1, move 4','move 4, move 4');
    if (spec.id === 'RESET') {
      for (let i=0;i<4;i++) step('move 4, move 4','move 4, move 4');
    }
  }
  return {match,a,b,seed,preview:f.preview};
}

function play(spec, saved, a, b, mode) {
  const match=restore(saved);
  if(match.serialize()!==saved) throw Error('Checkpoint differs after restore');
  const policySeed=spec.key+'/tested';
  const own=mode==='baseline' ? makePolicy(BASELINE,policySeed) : makeV02(mode,policySeed);
  const opponent=makePolicy(spec.opponent,spec.key+'/opponent');
  const actionsLog=[];
  while(!match.terminalResult()) {
    if(actionsLog.length>=LIMIT) throw Error('Decision cap exceeded');
    const x=own(match.observe(a),match.legalActions(a));
    const y=opponent(match.observe(b),match.legalActions(b));
    actionsLog.push([x,y]);
    match.step({[a]:x,[b]:y});
  }
  const game=match.terminalResult(), events=match.observe(a).events;
  return {o:game.winner===null?'D':game.winner===a?'W':'L', turns:game.turns, actions:actionsLog,
    trace:digest(JSON.stringify([match.serialize(),events])),
    roomStarts:events.filter(line=>line.startsWith('|-fieldstart|move: Trick Room')).length};
}

const failure = error => ({o:/Unsupported/.test(error.message)?'U':'F', error:error.message.split('\n')[0]});
function attempt(spec, mode) {
  const result={spec};
  try {
    const {match,a,b,seed,preview}=start(spec), saved=match.serialize();
    Object.assign(result,{seed,preview,checkpoint:digest(saved)});
    for (const [label,pilot] of [['baseline','baseline'],['candidate',mode]]) {
      try { result[label]=play(spec,saved,a,b,pilot); } catch(error) { result[label]=failure(error); }
    }
  } catch(error) { result.baseline=result.candidate=failure(error); }
  return result;
}

function summarize(rows) {
  const delta = row=>Number(row.candidate.o==='W')-Number(row.baseline.o==='W');
  const count = arm=>Object.fromEntries(['W','L','D','F','U'].map(o=>[o,arm.filter(x=>x.o===o).length]));
  const group = sample => ({n:sample.length, baseline:count(sample.map(row=>row.baseline)),
    candidate:count(sample.map(row=>row.candidate)), pp:100*sample.reduce((s,row)=>s+delta(row),0)/sample.length,
    firstChanged:sample.filter(r=>r.baseline.actions && r.candidate.actions &&
      r.baseline.actions[0][0]!==r.candidate.actions[0][0]).length});
  const groups = IDS.map(id=>rows.filter(r=>r.spec.id===id));
  const pools=groups.map(sample=>sample.reduce((pool,row)=>{
    pool.set(row.spec.key,(pool.get(row.spec.key)??0)+delta(row)); return pool;
  },new Map())).map(pool=>[...pool.values()]);
  let state=21871;
  const stats=Array.from({length:2000},()=>pools.reduce((sum,pool)=>{
    for(const entry of pool) {
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      sum+=pool[Math.floor(state/2**32*pool.length)];
    }
    return sum;
  },0)/rows.length*100).sort((a,b)=>a-b);
  return {...group(rows), interval95:[stats[50],stats[1950]], scenarios:Object.fromEntries(IDS.map((id,i)=>[id,group(groups[i])]))};
}

async function main(mode, output) {
  if (mode==='register') {console.log(JSON.stringify(register()));return;}
  if (!modes.includes(mode) || !output) throw Error('Expected registered mode and new output directory');
  const registration=register();
  const frozen=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/scouting-registration-v02-switch-audit.json')));
  if (JSON.stringify(registration)!==JSON.stringify(frozen)) throw Error('Frozen registration differs');
  const groups=Array.from({length:6},(_,i)=>frozen.plan.flatMap((spec,j)=>j%6===i?[{spec,j}]:[]));
  const rows=(await Promise.all(groups.map(group=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{group,mode}});
    worker.on('message',resolve); worker.on('error',reject); worker.on('exit',code=>{if(code)reject(Error('worker '+code));});
  })))).flat().sort((x,y)=>x.j-y.j).map(x=>x.result);
  const result={mode, registration:digest(JSON.stringify(frozen)), summary:summarize(rows), rows};
  fs.mkdirSync(output,{recursive:true});
  fs.writeFileSync(path.join(output,mode+'.json'),JSON.stringify(result)+'\n',{flag:'wx'});
  console.log(JSON.stringify({mode,...result.summary}));
}
if(!isMainThread) parentPort.postMessage(workerData.group.map(({spec,j})=>({j,result:attempt(spec,workerData.mode)})));
else if(require.main===module) main(process.argv[2],process.argv[3]).catch(e=>{console.error(e.message);process.exitCode=1;});

module.exports={start,attempt,register};
