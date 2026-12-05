'use strict';
const { Worker } = require('node:worker_threads');
const os = require('node:os');
const path = require('node:path');
function battleWorkers(maxWorkers = 8) {
  const workers = Array.from({length:Math.min(maxWorkers,os.availableParallelism())},
    () => new Worker(path.join(__dirname,'battle-worker.cjs')));
  async function execute(jobs, archive) {
    let next=0;
    const rows=Array(jobs.length);
    await Promise.all(workers.map(async worker=>{
      while(next<jobs.length) {
        const i=next++, job=jobs[i];
        const games=await new Promise((resolve,reject)=>{
          const onError=e=>{worker.off('message',onMessage);reject(e);};
          const onMessage=g=>{worker.off('error',onError);resolve(g);};
          worker.once('error',onError);
          worker.once('message',onMessage);
          worker.postMessage({...job,a:archive[job.a],b:archive[job.b]});
        });
        rows[i]={...job,games};
      }
    }));
    return rows;
  }
  return {execute,close:()=>Promise.all(workers.map(w=>w.terminate()))};
}
module.exports={battleWorkers};
