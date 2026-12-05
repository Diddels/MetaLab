'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { isDeepStrictEqual } = require('node:util');
const { buildField,collect,confirmationField } = require('./field.cjs');
const { signature } = require('../team-space.cjs');
const { tally } = require('../team-evaluation.cjs');
const { kingambitRole } = require('../kingambit-role.cjs');
const { battleWorkers } = require('../workers.cjs');
const root=path.join(__dirname,'../local-results/doubles40-50');
const load=name=>JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,name+'.json.gz'))));

async function run(){
  await collect();
  const archive=load('archive'), subject=kingambitRole().chosen.set;
  const scores=new Map();
  for(let block=0;block<16;block++) {
    for(const row of load('screen-'+String(block).padStart(2,'0'))) {
      if(!archive[row.a].some(s=>isDeepStrictEqual(s,subject))) continue;
      const rec=scores.get(row.a)||{W:0,D:0,L:0,failed:0};
      const counts=tally(row.games);
      for(const field of Object.keys(rec)) rec[field]+=counts[field];
      scores.set(row.a,rec);
    }
  }
  if(scores.size!==64 || [...scores.values()].some(s=>s.failed||s.W+s.L+s.D!==50)) throw Error('Role screen incomplete');
  const [id,screen]=[...scores].sort(([a,x],[b,y])=>(2*y.W+y.D)-(2*x.W+x.D)||a.localeCompare(b,'en'))[0];
  const teams=buildField();
  const panels={primary:teams.evaluation,confirmation:confirmationField(Object.values(archive).map(signature)).accepted};
  const jobs=[];
  for(const [label,panel] of Object.entries(panels)) for(const [i,sheet] of panel.entries()) for(const model of ['fast','bulk']) {
    const b=label+'/'+i+'/'+model;
    archive[b]=sheet[model];
    jobs.push({a:id,b,key:'metalab/40/chople-team/v1/'+b,pairs:label==='primary'?21:2*Math.ceil(1000/(8*panel.length)),version:'v2',styleOffset:i%2});
  }
  const workers=battleWorkers(4);
  try {
    const rows=await workers.execute(jobs,archive);
    const results=Object.fromEntries(Object.keys(panels).map(k=>[k,tally(rows.filter(r=>r.b.startsWith(k+'/')).flatMap(r=>r.games))]));
    const out={id,team:archive[id],candidates:scores.size,screen,results,rows};
    fs.writeFileSync(path.join(root,'role-team.json.gz'),zlib.gzipSync(JSON.stringify(out)));
    console.log(JSON.stringify({id,screen,results,team:archive[id].map(s=>s.species)}));
    if(Object.values(results).some(r=>r.failed)) throw Error('Incomplete role-team results');
  } finally {await workers.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
