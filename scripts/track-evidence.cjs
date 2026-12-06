'use strict';
// Research/QA only. Derive statistics from paired normalized observations.
// Never call the editorial reference websites or infer missing SP.
const fs=require('node:fs'),path=require('node:path');
const {loadFiles}=require('../site/competitive-builds.js');
function bump(map,k){map.set(k,(map.get(k)||0)+1);}
function distribution(map,denominator){
 return [...map.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([value,count])=>({value,count,denominator,percent:denominator?100*count/denominator:null}));
}
function summarize(rows){
 const teams=new Map(),species=new Map();
 for(const r of rows){
  const k=r.eventId+'/'+r.row;
  if(!teams.has(k))teams.set(k,new Set());
  if(teams.get(k).has(r.species))throw Error('Repeated species in accepted team');
  teams.get(k).add(r.species);
  if(!species.has(r.species))species.set(r.species,{count:0,forms:new Map(),items:new Map(),moves:new Map(),abilities:new Map(),natures:new Map(),points:new Map(),packages:new Map(),knownAbility:0,knownPoints:0});
  const s=species.get(r.species);s.count++;
  bump(s.forms,r.form);bump(s.items,r.item);bump(s.natures,r.nature);
  for(const move of r.moves)bump(s.moves,move);
  if(r.startingAbility!==null){s.knownAbility++;bump(s.abilities,r.startingAbility);}
  if(r.points!==null){s.knownPoints++;bump(s.points,JSON.stringify(r.points));}
  // Preserve co-observed set fields as a joint package; unknowns stay null.
  bump(s.packages,JSON.stringify({form:r.form,item:r.item,moves:r.moves.slice().sort(),nature:r.nature,startingAbility:r.startingAbility,statPoints:r.points}));
 }
 return {acceptedTeams:teams.size,memberObservations:rows.length,species:[...species.entries()].sort((a,b)=>b[1].count-a[1].count||a[0].localeCompare(b[0])).map(([name,s])=>({
  name,count:s.count,teamDenominator:teams.size,usagePercent:100*s.count/teams.size,
  forms:distribution(s.forms,s.count),items:distribution(s.items,s.count),moves:distribution(s.moves,s.count),natures:distribution(s.natures,s.count),
  startingAbilities:distribution(s.abilities,s.knownAbility),startingAbilityCoverage:{known:s.knownAbility,total:s.count},
  statPoints:distribution(s.points,s.knownPoints).map(({value,...v})=>({points:JSON.parse(value),...v})),statPointCoverage:{known:s.knownPoints,total:s.count},
  jointSets:distribution(s.packages,s.count).map(({value,...v})=>({set:JSON.parse(value),...v}))
 }))};
}
async function track(pairs){
 // Choose one latest whole snapshot per provider event; never append refreshed standings.
 const events=new Map();
 for(const {shared,validation} of pairs){
  const rows=await loadFiles(shared,validation);
  const ts=Date.parse(shared.retrievedAt);
  if(!Number.isFinite(ts))throw Error('Invalid snapshot date');
  for(const e of shared.events.filter(e=>e.final)){
   const current=events.get(e.id),data={id:e.id,title:e.title,date:e.date,sourceURL:e.sourceURL,coverage:e.coverage,retrievedAt:shared.retrievedAt,sourceDigest:shared.contentDigest,engineRevision:validation.engineRevision,rows:rows.filter(r=>r.eventId===e.id)};
   if(current&&Date.parse(current.retrievedAt)===ts&&current.sourceDigest!==data.sourceDigest)throw Error('Conflicting same-time event snapshots: '+e.id);
   if(!current||Date.parse(current.retrievedAt)<ts)events.set(e.id,data);
  }
 }
 const all=[...events.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||a.id.localeCompare(b.id));
 return {schemaVersion:1,kind:'metalab-tournament-statistics',regulation:'M-D',format:'Doubles',population:'accepted final tournament sheets only; not all entrants or ladder',statPointOrder:['hp','atk','def','spa','spd','spe'],
  events:all.map(({rows,...e})=>({...e,allAccepted:summarize(rows),reviewedTop20:summarize(rows.filter(r=>r.recommended))})),
  allAccepted:summarize(all.flatMap(e=>e.rows)),reviewedTop20:summarize(all.flatMap(e=>e.rows.filter(r=>r.recommended)))};
}
async function main(){
 const [out,...files]=process.argv.slice(2);
 if(!out||!files.length||files.some(f=>!f.endsWith('-shared.json')))throw Error('Usage: node scripts/track-evidence.cjs OUT.json SNAPSHOT-shared.json [...]');
 const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
 const report=await track(files.map(f=>({shared:read(f),validation:read(f.replace(/-shared\.json$/,'-validation.json'))})));
 fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log('Tournament statistics QA:',JSON.stringify({events:report.events.length,acceptedTeams:report.allAccepted.acceptedTeams,referenceTeams:report.reviewedTop20.acceptedTeams,species:report.allAccepted.species.length}));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={track,summarize};
