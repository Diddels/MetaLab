'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { collect,buildField } = require('./field.cjs');
const { winner } = require('../fixtures/top20-benchmarks.json');
const { kingambitRole } = require('../kingambit-role.cjs');
const { battleWorkers } = require('../workers.cjs');
const { tally } = require('../team-evaluation.cjs');

async function run(){
  await collect();
  const field=buildField(), role=kingambitRole(), slot=winner.findIndex(s=>s.species==='Kingambit');
  const anchor=structuredClone(winner);
  anchor[slot]=role.chosen.set;
  const archive={original:winner,chople:anchor};
  const jobs=[];
  for(const [i,sheet] of field.evaluation.entries()) {
    for(const model of ['fast','bulk']) {
      const b=i+'/'+model;
      archive[b]=sheet[model];
      for(const a of ['original','chople']) jobs.push({a,b,key:'metalab/40/chople/v1/'+b,pairs:21,version:'v2',styleOffset:i%2});
    }
  }
  const workers=battleWorkers(3);
  try {
    const rows=await workers.execute(jobs,archive);
    const scores=Object.fromEntries(['original','chople'].map(a=>[a,tally(rows.filter(r=>r.a===a).flatMap(r=>r.games))]));
    const out=path.join(__dirname,'../local-results');
    fs.mkdirSync(out,{recursive:true});
    fs.writeFileSync(path.join(out,'doubles40-kingambit.json.gz'),gzipSync(JSON.stringify({role,winner,anchor,slot,rows,scores,source:field.metadata})));
    console.log(JSON.stringify(scores));
    if(Object.values(scores).some(x=>x.failed)) throw Error('Incomplete role comparison');
  } finally {await workers.close();}
}
if(require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
