'use strict';
const { parentPort } = require('node:worker_threads');
const { createBattle } = require('../engine.cjs');
const { makePlayer } = require('./player.cjs');
const { digest } = require('./pool.cjs');
function play(a, b, key, swap, style) {
  const seed = 'gen5,' + digest(key + '/mechanics').slice(0,16);
  const match = createBattle({ teams: swap ? {p1:b, p2:a} : {p1:a, p2:b}, seed });
  const aID = swap ? 'p2':'p1', bID = swap ? 'p1':'p2';
  const playerA = makePlayer(key+'/A',style), playerB = makePlayer(key+'/B',style);
  let brought, result, steps=0;
  while (!(result=match.terminalResult())) {
    if (++steps>256) throw Error('256-decision cap');
    const va = match.observe(aID), vb = match.observe(bID);
    const ca = playerA(va,match.legalActions(aID)), cb = playerB(vb,match.legalActions(bID));
    if (va.request.teamPreview) brought = [ca.slice(5),cb.slice(5)];
    match.step({[aID]:ca,[bID]:cb});
  }
  return { outcome: result.winner===null?'D':result.winner===aID?'W':'L', turns:result.turns, brought,
    trace:digest(JSON.stringify([match.serialize(),match.observe(aID).events,match.observe(bID).events])) };
}
function runJob(job) {
  const games=[];
  for(let n=0;n<job.pairs;n++) {
    const key=job.key+'/'+n, style=n%2?'pressure':'control';
    for(const swap of [false,true]) {
      try { games.push({key,swap,style,...play(job.a,job.b,key,swap,style)}); }
      catch(e) { games.push({key,swap,style,error:e.message}); }
    }
  }
  return games;
}
if(parentPort) parentPort.on('message',job=>parentPort.postMessage(runJob(job)));
module.exports={play,runJob};
