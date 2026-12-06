'use strict';
// A single portable evidence boundary for web and research consumers.
// No modeled EV/SP spreads, player identifiers or mutable game objects.
const {createHash}=require('node:crypto');
const {points}=require('./competitive-evidence.cjs');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function audit(snapshot,c){
 const groups=new Map();
 function add(event,issue,fields,top){
  const k=JSON.stringify([issue,fields]);let g=groups.get(k);
  if(!g){g={issue,...fields,count:0,top20Count:0,events:{}};groups.set(k,g);}
  g.count++;if(top)g.top20Count++;g.events[event]=(g.events[event]||0)+1;
 }
 let teams=0,excluded=0,topExcluded=0;
 for(const e of snapshot.events){
  for(const p of e.players){
   teams++;if(p.usable)continue;excluded++;
   const top=e.final&&Number.isInteger(p.placing)&&p.placing>=1&&p.placing<=20;
   if(top)topExcluded++;
   for(const issue of p.issues){
    if(issue==='member validation needs review')continue;
    const fields={};
    if(issue==='duplicate held item')fields.items=[...new Set(p.members.map(m=>m.item).filter((x,i,a)=>x&&a.indexOf(x)!==i))].sort();
    add(e.id,issue,fields,top);
   }
   for(const m of p.members){
    const base={species:m.species||null,megaCandidate:m.megaCandidate||null};
    for(const issue of m.issues){
     const fields={...base};
     if(issue==='unverified starting ability'){
      fields.submittedAbility=m.ability;fields.expectedStartingAbilities=m.species?c.abilityOptions(m.species):[];
      fields.possibleMegaAbilities=m.megaCandidate?c.megaAbilities(m.megaCandidate):[];
     }
     if(issue==='unlearnable move')fields.moves=m.moves.filter(n=>!c.learnableMoves(m.species).some(x=>x.toLowerCase()===n.toLowerCase()));
     if(issue==='Assault Vest with status move')fields.moves=m.moves.filter(n=>c.moveInfo(n)?.category==='status');
     if(issue==='invalid or duplicate moves')fields.moveCount=m.moves.length;
     if(issue==='incompatible item')fields.item=m.item;
     add(e.id,issue,fields,top);
    }
    for(const [condition,issue] of [[m.moves.length!==4,'missing four moves'],[m.item===null,'missing or unknown item'],[!m.ability,'missing ability'],[!m.nature,'missing nature']])if(condition)add(e.id,issue,base,top);
   }
  }
 }
 return {teams,excluded,topExcluded,groups:[...groups.values()].sort((a,b)=>b.top20Count-a.top20Count||b.count-a.count||a.issue.localeCompare(b.issue))};
}
function share(snapshot){
 if(snapshot.schemaVersion!==1||snapshot.regulation!=='M-D'||snapshot.format!=='Doubles')throw Error('Unsupported evidence snapshot');
 const seen=new Set(),events=[];
 for(const e of snapshot.events){
  if(e.regulation!==snapshot.regulation||e.format!==snapshot.format||seen.has(e.id))throw Error('Conflicting or duplicate event');
  seen.add(e.id);
  const teams=e.players.map((p,i)=>{
   const reference=!!(e.final&&p.usable&&Number.isInteger(p.placing)&&p.placing>=1&&p.placing<=20&&e.referenceEntrants.includes(p.entrant));
   // Source row position is an address within this dated snapshot, not a persistent player identity.
   const members=p.members.map(m=>{
    const sp=m.spreadStatus==='published'?points(m.statPoints):null;
    if(m.spreadStatus==='published'&&!sp)throw Error('Invalid published SP');
    return {species:m.species,megaCandidate:m.megaCandidate,item:m.item,ability:m.ability,nature:m.nature,moves:m.moves.slice(),statPoints:sp,spreadStatus:sp?'published':'unknown',issues:m.issues.slice(),completeSet:m.completeSet};
   });
   if(p.usable&&(members.length!==6||members.some(m=>!m.completeSet||m.issues.length)||p.issues.length))throw Error('Inconsistent validated team');
   return {row:i+1,placing:p.placing,record:{...p.record},validation:p.usable?'catalogue-validated':'quarantined',reference,members,issues:p.issues.slice()};
  });
  events.push({id:e.id,title:e.title,date:e.date,sourceURL:e.sourceURL,completion:e.completion,final:e.final,regulationEvidence:e.regulationEvidence,completionEvidence:e.completionEvidence,coverage:e.coverage,teams});
 }
 const body={schemaVersion:1,kind:'metalab-competitive-evidence',regulation:snapshot.regulation,format:snapshot.format,retrievedAt:snapshot.retrievedAt,sourceSchemaVersion:snapshot.schemaVersion,
  policy:{referenceRule:'Final validated actual Top 20; no replacement',statPoints:'Only explicitly published points; never assume missing points',validation:'Catalogue checks; not full simulator legality',ladder:'Independent marginals, never joined to tournament sets'},events,
  ladder:snapshot.ladder?structuredClone(snapshot.ladder):null,
  unavailableSources:snapshot.errors.map(e=>({source:e.source,eventId:e.id??null,stage:e.stage??null,httpStatus:e.httpStatus??null}))};
 return {...body,contentDigest:hash(body)};
}
module.exports={audit,share};
