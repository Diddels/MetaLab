'use strict';
const fs = require('node:fs');
const { createBattle } = require('./engine.cjs');
const { makePolicy } = require('./policies.cjs');
const { finishGame } = require('./battle-runner.cjs');
const { digest } = require('./seeds.cjs');

function previewActions(options, legal) {
  const allowed=new Set();
  for (const {selection} of options) {
    if (!/^[1-6]{4}$/.test(selection) || new Set(selection).size !== 4) throw Error('Invalid bring-four plan');
    const [a,b,c,d]=selection;
    for (const team of [a+b+c+d,b+a+c+d,a+b+d+c,b+a+d+c]) allowed.add('team '+team);
  }
  const filtered=legal.filter(action=>allowed.has(action));
  if (!filtered.length) throw Error('No legal candidate bring-four');
  return filtered;
}

function game(candidate, opponent, key, swap, restricted) {
  const a=swap?'p2':'p1', b=swap?'p1':'p2', pilot='control-v3';
  const match=createBattle({teams:{[a]:candidate.team,[b]:opponent},seed:'gen5,'+digest(key+'/mechanics').slice(0,16)});
  const options=match.legalActions(a);
  const registered=previewActions(candidate.options, options);
  const mine=makePolicy(pilot,key+'/preview-a')(match.observe(a),restricted?registered:options);
  const theirs=makePolicy(pilot,key+'/preview-b')(match.observe(b),match.legalActions(b));
  match.step({[a]:mine,[b]:theirs});
  const result=finishGame(match,{policies:{[a]:pilot,[b]:pilot},policySeeds:{[a]:key+'/battle-a',[b]:key+'/battle-b'}});
  return {own:mine,opponent:theirs,naturalMatch:registered.includes(mine),turns:result.turns,
    o:result.winner===null?'D':result.winner===a?'W':'L',trace:digest(result.snapshot)};
}

function compare(reg, training) {
  if (training.registration!==digest(JSON.stringify(reg))) throw Error('Registration and finalist results disagree');
  const cases=training.finalists[1].flatMap(({id})=>reg.holdout.flatMap((opponent,index)=>
    Array.from({length:6},(_,seed)=>[false,true].map(swap=>({id,index,seed,swap,opponent}))).flat()));
  return cases.map(({id,index,seed,swap,opponent})=>{
    const result={id,opponent:index,seed,swap};
    const key='team-preview-v01/'+index+'/'+seed;
    for (const [arm, restricted] of [['open',false],['planned',true]]) {
      try { result[arm]=game(reg.experimental[Number(id.slice(1))],opponent,key,swap,restricted); }
      catch(error) { result[arm]={o:/Unsupported/.test(error.message)?'U':'F',error:error.message}; }
    }
    return result;
  });
}

if (require.main===module) {
  const [registration, finals, output] = process.argv.slice(2);
  const read = name => JSON.parse(fs.readFileSync(name,'utf8'));
  const rows=compare(read(registration),read(finals));
  const count = arm => Object.fromEntries(['W','L','D','F','U'].map(o=>[o,rows.filter(row=>row[arm].o===o).length]));
  const byOpponent = Array.from({length:8},(_,index)=>{
    const selected=rows.filter(row=>row.opponent===index);
    return 100*selected.reduce((sum,row)=>sum+Number(row.planned.o==='W')-Number(row.open.o==='W'),0)/selected.length;
  });
  let state=18093;
  const samples=Array.from({length:2000},()=>byOpponent.reduce(sum=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return sum+byOpponent[Math.floor(state/2**32*byOpponent.length)];
  },0)/byOpponent.length).sort((a,b)=>a-b);
  const summary={rows:rows.length,open:count('open'),planned:count('planned'),
    switched:rows.filter(row=>row.open.own!==row.planned.own).length,byOpponent,interval95:[samples[50],samples[1950]]};
  fs.writeFileSync(output,JSON.stringify({summary,rows})+'\n',{flag:'wx'});
  console.log(JSON.stringify(summary));
}

module.exports={previewActions};
