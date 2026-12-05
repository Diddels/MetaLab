'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const { battleWorkers } = require('../workers.cjs');
const dir = path.join(__dirname,'../local-results/doubles40-50');
const load = name => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,name+'.json.gz'))));

async function replay(){
  const archive=load('archive'), holdout=load('holdout'), confirmation=load('confirmation');
  for(const [i,sheet] of confirmation.accepted.entries()) {
    for(const mode of ['fast','bulk']) archive['sheet/'+i+'/'+mode]=sheet[mode];
  }
  const sample=[...holdout,...confirmation.rows.filter(r=>r.a===confirmation.nominated)];
  const workers=battleWorkers(6);
  try {
    const replay=await workers.execute(sample.map(({games,...job})=>({...job,pairs:1})),archive);
    for(const [i,r] of replay.entries()) assert.deepEqual(r.games,sample[i].games.slice(0,2));
    console.log('Reproduced both seats with exact outcomes, selections and trace hashes in',replay.length*2,'evaluation games');
  } finally {await workers.close();}
}
replay().catch(e=>{console.error(e);process.exitCode=1;});
