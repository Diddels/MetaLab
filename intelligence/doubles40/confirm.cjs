'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { collect, confirmationField } = require('./field.cjs');
const { signature } = require('../team-space.cjs');
const { tally } = require('../team-evaluation.cjs');
const { battleWorkers } = require('../workers.cjs');
const dir = path.join(__dirname,process.argv.includes('--historical')?'../local-results/doubles40-50':'../local-results/doubles40-paired-items');
const load = name => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,name+'.json.gz'))));

async function run() {
  await collect();
  const archive=load('archive'), manifest=load('manifest');
  const held=load('holdout');
  const scores=manifest.finalists.map(id=>({id,...tally(held.filter(r=>r.a===id).flatMap(r=>r.games))}));
  if(scores.some(s=>s.failed)) throw Error('Primary evaluation incomplete');
  scores.sort((a,b)=>(2*b.W+b.D)-(2*a.W+a.D)||a.id.localeCompare(b.id,'en'));
  const nominated=scores[0].id;
  const {accepted,skipped}=confirmationField(Object.values(archive).map(signature));
  if(!accepted.length) throw Error('No unseen teams available');
  // Both pilots get equal weight for each sheet and point model, with at least 1,000 games per finalist.
  const pairs=2*Math.ceil(1000/(8*accepted.length));
  const jobs=[];
  for(const [i,sheet] of accepted.entries()) for(const model of ['fast','bulk']) {
    const b='sheet/'+i+'/'+model;
    archive[b]=sheet[model];
    for(const a of manifest.finalists) jobs.push({a,b,key:'metalab/40/confirm/v1/'+i+'/'+model,pairs,version:'v2'});
  }
  const workers=battleWorkers(10);
  try {
    const rows=await workers.execute(jobs,archive);
    const total=tally(rows.flatMap(r=>r.games));
    fs.writeFileSync(path.join(dir,'confirmation.json.gz'),zlib.gzipSync(JSON.stringify({nominated,accepted,skipped,rows,total})));
    console.log(accepted.length,'fresh sheets;',JSON.stringify(total));
    if(total.failed) throw Error('Incomplete confirmation');
  } finally {await workers.close();}
}
if(require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
