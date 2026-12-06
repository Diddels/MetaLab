'use strict';
const assert=require('node:assert/strict');
const {discover}=require('../scripts/discover-evidence.cjs');
const now=Date.parse('2026-12-07T06:00:00Z');
const id='111111111111111111111111',wrong='222222222222222222222222',old='333333333333333333333333',custom='444444444444444444444444',hidden='555555555555555555555555';
const row=(id,format,name,date='2026-12-05T12:00:00Z')=>({id,game:'VGC',format,name,date,players:32});
const rows=[row(id,'MD','Standard cup'),row(wrong,'MC','Regulation M-D cup'),row(id,'MD','Standard cup'),row(old,'MD','Old cup','2026-11-20T12:00:00Z'),row(custom,'MD','Off Meta cup'),row(hidden,'MD','Hidden cup')];
(async()=>{
 const calls=[];
 const mock=async u=>{
  calls.push(u);
  if(u.endsWith('/games'))return [{id:'VGC',formats:{MD:'Regulation M-D',MC:'Regulation M-C'}},{id:'PTCG',formats:{MD:'Regulation M-D'}}];
  if(u.includes('/tournaments?')){assert.ok(u.includes('game=VGC'));assert.ok(!u.includes('format='));return rows;}
  const event=rows.find(r=>u.endsWith(r.id+'/details'));
  if(!event){const e=Error('Unavailable');e.httpStatus=400;throw e;}
  return {...event,isPublic:event.id!==hidden,decklists:true,finished:true};
 };
 const r=await discover({fetcher:mock,pause:async()=>{},now});
 assert.equal(r.status,'partial');
 assert.equal(r.candidates.filter(x=>x.id===id).length,1);
 assert.equal(r.candidates.find(x=>x.id===id).status,'candidate-needs-review');
 assert.equal(r.candidates.find(x=>x.id===wrong).status,'needs-review');
 assert.equal(r.candidates.find(x=>x.id===custom).status,'needs-review');
 assert.equal(r.candidates.find(x=>x.id===hidden).title,null);
 assert.ok(!r.candidates.some(x=>x.id===old));
 assert.equal(r.candidates.filter(x=>x.reasons.includes('research-lead')).length,3);
 assert.ok(!calls.some(u=>u.includes('/standings')));
 let count=0;
 const pre=await discover({now:Date.parse('2026-12-06T22:59:59Z'),scheduled:true,fetcher:async()=>{count++;},pause:async()=>{}});
 assert.equal(pre.status,'outside-scheduled-window');assert.equal(count,0);
 const limited=await discover({now,fetcher:async()=>{count++;const e=Error('Rate limited');e.httpStatus=429;throw e;},pause:async()=>{}});
 assert.equal(count,1);assert.equal(limited.status,'partial');assert.equal(limited.limited,true);
 console.log('Discovery QA passed: scheduled start, documented metadata, format conflicts, deduplication, privacy, research leads and rate-limit stop.');
})().catch(e=>{console.error(e);process.exitCode=1;});
