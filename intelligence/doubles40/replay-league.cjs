'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { battleWorkers } = require('../workers.cjs');
const { digest } = require('../seeds.cjs');
const { tally } = require('../team-evaluation.cjs');

async function run(){
  const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures/doubles40-league.json'),'utf8'));
  const jobs=[];
  for(const [i,a] of fixture.order.entries()) for(let j=i+1;j<fixture.order.length;j++) {
    jobs.push({a,b:fixture.order[j],key:'metalab/40/v1/league/'+i+'/'+j,pairs:6,version:'v2'});
  }
  const workers=battleWorkers(4);
  try {
    const rows=await workers.execute(jobs,fixture.teams);
    const results=tally(rows.flatMap(r=>r.games));
    const hash=digest(JSON.stringify(rows));
    if(hash!==fixture.sha256 || results.failed || results.W+results.L+results.D!==792) throw Error('League replay mismatch: '+hash);
    console.log('Reproduced 792 finalist games and decision traces; SHA-256 '+hash);
  } finally {await workers.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
