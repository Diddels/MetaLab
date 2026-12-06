'use strict';
// A publication gate separate from data collection and UI. Default-deny.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {loadCatalogue}=require('./evidence-catalogue.cjs');
const {reviewedEvents}=require('./competitive-evidence.cjs');
const {loadFiles,loadFeed,feedKind}=require('../site/competitive-builds.js');
const PIN='7aa073fb2e466ad984fa24619312f87e42543a46';
const POLICY=path.resolve(__dirname,'../config/competitive-publication.json');
const digest=body=>createHash('sha256').update(JSON.stringify(body)).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function gate(policy,now=Date.now()){
 const p=policy?.permission;
 return policy?.schemaVersion===1&&policy.regulation==='M-D'&&policy.format==='Doubles'&&policy.source==='Limitless'&&policy.publicDelivery===true&&
 p?.confirmed===true&&p.commercialUseConfirmed===true&&typeof p.evidence==='string'&&p.evidence.trim().length>0&&Number.isFinite(Date.parse(p.reviewedAt))&&Date.parse(p.reviewedAt)<=now&&
 policy.notBefore==='2026-12-06T23:00:00Z'&&policy.notAfter==='2027-01-06T02:00:00Z'&&now>=Date.parse(policy.notBefore)&&now<Date.parse(policy.notAfter);
}
async function prepare(shared,report,c,now=Date.now(),required=Object.keys(reviewedEvents).filter(id=>reviewedEvents[id].completed)){
 const builds=await loadFiles(shared,report);
 if(!builds.length||report.engineRevision!==PIN)throw Error('Missing validated builds.');
 const events=[];
 for(const id of required){
  const e=shared.events.find(e=>e.id===id);
  if(!e?.final||!Number.isInteger(e.coverage?.reportedPlayers)||e.teams.length!==e.coverage.reportedPlayers||e.coverage.publishedSix!==e.teams.length)throw Error('Incomplete reviewed event '+id);
 }
 for(const e of shared.events.filter(e=>e.final)){
  const rows=builds.filter(r=>r.eventId===e.id);
  if(!rows.length)throw Error('No accepted builds for final event '+e.id);
  events.push({id:e.id,title:e.title,date:e.date,reportedPlayers:e.coverage?.reportedPlayers??null,acceptedTeams:new Set(rows.map(r=>r.row)).size,referenceTeams:new Set(rows.filter(r=>r.recommended).map(r=>r.row)).size});
 }
 const body={kind:feedKind,schemaVersion:1,source:'Limitless',regulation:'M-D',format:'Doubles',engineRevision:PIN,sourceDigest:shared.contentDigest,retrievedAt:shared.retrievedAt,events,builds};
 const feed={...body,contentDigest:digest(body)};
 await loadFeed(feed,c,now);
 return feed;
}
function noRegression(previous,next){
 if(Date.parse(next.retrievedAt)<Date.parse(previous.retrievedAt))throw Error('Candidate snapshot older than last known good.');
 for(const e of previous.events){
  const n=next.events.find(x=>x.id===e.id);
  if(!n||n.acceptedTeams<e.acceptedTeams||n.referenceTeams<e.referenceTeams)throw Error('Candidate loses validated coverage for '+e.id+'; review required.');
 }
}
function atomic(file,value){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const temp=file+'.'+process.pid+'.tmp';
 fs.writeFileSync(temp,JSON.stringify(value)+'\n',{flag:'wx'});
 fs.renameSync(temp,file);
}
async function promote(policy,shared,report,cache,c,now=Date.now()){
 if(!gate(policy,now))throw Error('Public delivery is disabled.');
 const next=await prepare(shared,report,c,now);
 if(fs.existsSync(cache)){
  let previous=null;
  try{const candidate=read(cache);await loadFeed(candidate,c,now);previous=candidate;}
  catch{console.warn('Cached feed is not valid for this season; replacing only with the fully validated candidate.');}
  if(previous)noRegression(previous,next);
 }
 atomic(cache,next);return next;
}
async function stage(policy,cache,target,c,now=Date.now()){
 // Always remove previous output before checking permission, scope or integrity.
 fs.rmSync(target,{force:true});
 if(!gate(policy,now))return {status:'disabled'};
 if(!fs.existsSync(cache))return {status:'unavailable'};
 const feed=read(cache);
 await loadFeed(feed,c,now);atomic(target,feed);
 return {status:'available',retrievedAt:feed.retrievedAt,builds:feed.builds.length};
}
async function stageSummary(policy,feedPath,target,c,now=Date.now()){
 fs.rmSync(target,{force:true});
 if(!gate(policy,now))return {status:'disabled'};
 if(!fs.existsSync(feedPath))return {status:'unavailable'};
 const feed=read(feedPath);
 await loadFeed(feed,c,now);
 const api=require('../site/tournament-summary.js');
 const summary=await api.fromFeed(feed);
 await api.load(summary,now);
 atomic(target,summary);return {status:'available',events:summary.events.length,retrievedAt:summary.retrievedAt};
}
async function main(){
 const [cmd,...args]=process.argv.slice(2),policy=read(POLICY);
 if(cmd==='gate'){console.log(gate(policy));return;}
 const c=loadCatalogue();
 if(cmd==='prepare'){
  const [shared,validation,out]=args;if(!out)throw Error('Expected shared, validation and output paths.');
  const feed=await prepare(read(shared),read(validation),c);atomic(out,feed);
  console.log('Prepared compact feed in QA only:',feed.builds.length);return;
 }
 if(cmd==='promote'){
  const [shared,validation,cache]=args;if(!cache)throw Error('Expected shared, validation and cache paths.');
  const feed=await promote(policy,read(shared),read(validation),cache,c);
  console.log('Promoted validated feed:',feed.builds.length);return;
 }
 if(cmd==='stage-summary'){
  const [feed,target]=args;if(!target)throw Error('Expected feed and summary output paths.');
  console.log('Tournament spotlight delivery:',JSON.stringify(await stageSummary(policy,feed,target,c)));return;
 }
 if(cmd==='stage'){
  const [cache,target]=args;if(!target)throw Error('Expected cache and site output paths.');
  console.log('Competitive delivery:',JSON.stringify(await stage(policy,cache,target,c)));return;
 }
 throw Error('Expected gate, prepare, promote, stage or stage-summary.');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={gate,prepare,noRegression,promote,stage,stageSummary};
