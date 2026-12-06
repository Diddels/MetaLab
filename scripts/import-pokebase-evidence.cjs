'use strict';
// Accept a permission-reviewed LOCAL normalized export. This is MetaLab's
// import contract, not a claimed PokéBase API or a scraper.
// Keep supplements separate from the observed Limitless population.
const fs=require('node:fs'),path=require('node:path');
const {normalizeMember,points}=require('./competitive-evidence.cjs');
const {loadCatalogue}=require('./evidence-catalogue.cjs');
const {loadFiles}=require('../site/competitive-builds.js');
const {permitted,directory,immutable,sha}=require('./archive-evidence.cjs');
const STATS=['hp','atk','def','spa','spd','spe'];
const text=x=>typeof x==='string'&&x.trim()&&x.length<=200&&!/[\x00-\x1f\x7f]/.test(x);
function sourceURL(value){
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='pokebase.app'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname.startsWith('/pokemon-champions/');}catch{return false;}
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sorted=x=>x.slice().sort();
function normalize(input,permission,c){
 if(!permitted(permission,'PokéBase'))throw Error('Confirmed PokéBase local storage and research permission required');
 if(input?.kind!=='metalab-pokebase-export'||input.schemaVersion!==1||input.regulation!=='M-D'||input.format!=='Doubles'||input.source!=='PokéBase'||!Number.isFinite(Date.parse(input.retrievedAt))||Date.parse(input.retrievedAt)<Date.parse('2026-12-02T02:00:00Z')||Date.parse(input.retrievedAt)>=Date.parse('2027-03-03T02:00:00Z')||!Array.isArray(input.records)||!input.records.length||input.records.length>10000)throw Error('Invalid local export contract');
 const seen=new Set(),targets=new Set(),records=[];
 for(const raw of input.records){
  if(!text(raw.recordId)||seen.has(raw.recordId)||!sourceURL(raw.sourceURL)||!['published-build','tournament-member'].includes(raw.observationType))throw Error('Invalid or duplicate build provenance');
  seen.add(raw.recordId);
  // An explicitly observed spread is distinct from a recommendation, EVs,
  // calculator preset, or marginal distribution. No conversions or guesses.
  if(!['published','unknown'].includes(raw.spreadStatus))throw Error('Unsupported spread status');
  if(raw.spreadStatus==='published'&&(raw.statPointUnit!=='champions-sp'||!points(raw.statPoints)))throw Error('Expected explicit legal Champions SP');
  if(raw.spreadStatus==='unknown'&&raw.statPoints!=null)throw Error('Unknown spread must be null');
  if(Object.hasOwn(raw,'evs')||Object.hasOwn(raw,'sp'))throw Error('Ambiguous stat units');
  const m=normalizeMember({species:raw.species,item:raw.item,ability:raw.ability,nature:raw.nature,moves:raw.moves,statPoints:raw.spreadStatus==='published'?raw.statPoints:null},c);
  if(!m.completeSet)throw Error('Incomplete or unsupported published set: '+raw.recordId);
  const target=raw.target??null;
  if(raw.observationType==='tournament-member'){
   if(!target||!/^[a-f0-9]{24}$/.test(target.eventId)||!/^[a-f0-9]{64}$/.test(target.sourceDigest)||!Number.isInteger(target.row)||target.row<1||!Number.isInteger(target.member)||target.member<1||target.member>6||!text(target.matchEvidence))throw Error('Tournament member needs exact snapshot, row, member and identity evidence');
   const key=[target.sourceDigest,target.eventId,target.row,target.member].join('/');
   if(targets.has(key))throw Error('Duplicate tournament member target');
   targets.add(key);
  }else if(target!==null)throw Error('Independent build must not be assigned to a tournament');
  records.push({recordId:raw.recordId,sourceURL:raw.sourceURL,observationType:raw.observationType,target:target?{eventId:target.eventId,sourceDigest:target.sourceDigest,row:target.row,member:target.member,matchEvidence:target.matchEvidence}:null,
   species:m.species,form:m.megaCandidate||m.species,item:m.item,nature:m.nature,startingAbility:m.ability,moves:m.moves,statPoints:m.statPoints,spreadStatus:m.spreadStatus});
 }
 return {schemaVersion:1,kind:'metalab-pokebase-supplement',source:'PokéBase',regulation:'M-D',format:'Doubles',retrievedAt:input.retrievedAt,records};
}
async function reconcile(supplement,pairs){
 const byDigest=new Map(),reports=new Map(),conflicts=new Set();
 for(const p of pairs){
  const rows=await loadFiles(p.shared,p.validation),key=p.shared.contentDigest,report=sha(p.validation);
  if(reports.has(key)&&reports.get(key)!==report)conflicts.add(key);
  byDigest.set(key,rows);reports.set(key,report);
 }
 return supplement.records.map(r=>{
  if(!r.target)return {recordId:r.recordId,status:'independent-build-candidate'};
  const t=r.target,rows=byDigest.get(t.sourceDigest);
  if(conflicts.has(t.sourceDigest))return {recordId:r.recordId,status:'validation-version-conflict'};
  const match=rows?.find(x=>x.eventId===t.eventId&&x.row===t.row&&x.member===t.member);
  if(!match)return {recordId:r.recordId,status:'target-unavailable-or-quarantined'};
  if(match.species!==r.species||match.form!==r.form||match.item!==r.item||match.nature!==r.nature||!same(sorted(match.moves),sorted(r.moves))||match.startingAbility!==null&&match.startingAbility!==r.startingAbility)return {recordId:r.recordId,status:'set-conflict'};
  const sp=r.statPoints?STATS.map(k=>r.statPoints[k]):null;
  if(match.points&&sp&&!same(match.points,sp))return {recordId:r.recordId,status:'stat-point-conflict'};
  return {recordId:r.recordId,status:'exact-set-match-review-required',proposedStartingAbility:match.startingAbility===null?r.startingAbility:null,proposedStatPoints:match.points===null?sp:null,
   limitations:'Source identity and published spread require human verification; rerun pinned full-team legality before accepting. No mutation or new tournament entrant.'};
 });
}
async function main(){
 const [dir,inputFile,permissionFile]=process.argv.slice(2);
 if(!permissionFile)throw Error('Usage: node scripts/import-pokebase-evidence.cjs ARCHIVE LOCAL_EXPORT.json PERMISSION.json');
 const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
 const permission=read(permissionFile),supplement=normalize(read(inputFile),permission,loadCatalogue());
 const root=directory(dir),pairs=await require('./archive-evidence.cjs').pairs(root);
 const review=await reconcile(supplement,pairs);
 const payload={schemaVersion:1,kind:'metalab-pokebase-review',supplement,review};
 const key=sha(payload),receipt={schemaVersion:1,kind:'metalab-archive-permission',source:'PokéBase',snapshotKey:key,permissionReference:permission.permissionReference};
 immutable(path.join(root,'permissions'),sha(receipt),receipt);
 const result=immutable(path.join(root,'supplements'),key,payload);
 console.log(JSON.stringify({added:result.added,records:review.length,statuses:review.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{})}));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={normalize,reconcile};
