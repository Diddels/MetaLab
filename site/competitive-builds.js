/* Read-only local competitive evidence picker. No external API or automatic publication. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MetaLabCompetitiveBuilds=api;})(typeof globalThis==='object'?globalThis:this,()=>{
'use strict';
const stats=['hp','atk','def','spa','spd','spe'];
const valid=p=>Array.isArray(p)&&p.length===6&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=32)&&p.reduce((a,b)=>a+b,0)<=66;
const accepted=new Set(['battle-ready','competitive-evidence']);
const enginePin='7aa073fb2e466ad984fa24619312f87e42543a46';
function rows(shared,validation){
 if(shared?.kind!=='metalab-competitive-evidence'||shared.schemaVersion!==1||shared.regulation!=='M-D'||shared.format!=='Doubles'||!Array.isArray(shared.events)||
 validation?.kind!=='metalab-evidence-validation'||validation.schemaVersion!==1||validation.sourceDigest!==shared.contentDigest||validation.engineRevision!==enginePin||!Array.isArray(validation.events))throw Error('Choose matching M-D shared and validation files.');
 const out=[],seen=new Set(),results=new Map(validation.events.map(e=>[e.id,e]));
 if(results.size!==validation.events.length||results.size!==shared.events.length)throw Error('Event mismatch');
 for(const e of shared.events){
  if(seen.has(e.id)||!Array.isArray(e.teams))throw Error('Duplicate or malformed event');seen.add(e.id);
  const ve=results.get(e.id);if(!ve||!Array.isArray(ve.teams)||ve.teams.length!==e.teams.length)throw Error('Incomplete validation results');
  const byRow=new Map(ve.teams.map(t=>[t.row,t]));
  if(byRow.size!==ve.teams.length||new Set(e.teams.map(t=>t.row)).size!==e.teams.length)throw Error('Duplicate sheet row');
  for(const t of e.teams){
   const v=byRow.get(t.row);
   if(!v||v.placing!==t.placing||v.originalReference!==t.reference)throw Error('Sheet validation mismatch');
   if(!e.final||!accepted.has(v.level)||v.legality!=='legal-completion-found')continue;
   if(t.members.length!==6||v.memberEvidence?.length!==6)throw Error('Malformed validated team');
   const top=Number.isInteger(t.placing)&&t.placing>=1&&t.placing<=20;
   for(const [i,m] of t.members.entries()){
    const a=v.memberEvidence[i];
    if(a.submittedAbility!==m.ability||a.issues?.length||!m.species||typeof m.item!=='string'||!m.nature||!Array.isArray(m.moves)||m.moves.length!==4||new Set(m.moves).size!==4)throw Error('Malformed validated member');
    const points=m.spreadStatus==='published'?stats.map(k=>m.statPoints?.[k]):null;
    if(points&&!valid(points))throw Error('Invalid published points');
    out.push({eventId:e.id,event:String(e.title),date:e.date,row:t.row,member:i+1,placing:t.placing,sourceURL:'https://play.limitlesstcg.com/tournament/'+encodeURIComponent(e.id)+'/details',
     species:m.species,form:m.megaCandidate||m.species,item:m.item,nature:m.nature,moves:m.moves.slice(),startingAbility:a.startingAbility||null,megaAbility:a.megaAbility||null,points,
     recommended:top&&t.reference===true&&v.referenceCandidate===true,topCandidate:top&&v.referenceCandidate===true,level:v.level,snapshot:shared.retrievedAt});
   }
  }
 }
 return out.sort((a,b)=>Number(b.recommended)-Number(a.recommended)||Number(b.topCandidate)-Number(a.topCandidate)||(a.placing??Infinity)-(b.placing??Infinity)||a.event.localeCompare(b.event)||a.row-b.row||a.member-b.member);
}
function makeBuild(row,choice,c){
 const f=c.exactForm(row.form);if(!f||c.preMegaName(f.name)!==row.species||!c.availableItems(f.name).includes(row.item)&&row.item!=='')throw Error('Form or item no longer supported');
 if(f.stone&&f.stone!==row.item||!f.stone&&c.itemForms(f.name).some(m=>m.stone&&m.stone===row.item))throw Error('Mega Stone mismatch');
 const ability=row.startingAbility||choice.ability;
 if(!ability||!c.abilityOptions(f.name).includes(ability))throw Error('Choose a supported starting ability.');
 if(!c.natureName(row.nature))throw Error('Nature no longer supported');
 const points=row.points||choice.points;
 if(!valid(points))throw Error('Choose six legal Stat Points (0–32 each, 66 total).');
 const allowed=c.learnableMoves(f.name);
 if(row.moves.length!==4||new Set(row.moves).size!==4||row.moves.some(m=>!allowed.includes(m)||row.item==='Assault Vest'&&c.moveInfo(m)?.category==='status'))throw Error('Moveset no longer supported');
 const label='Tournament baseline: '+row.event+' · place '+(row.placing??'unknown')+' · row '+row.row+' · '+row.sourceURL+' · snapshot '+row.snapshot;
 const assumptions=(row.points?'Published SP':'SP assumption: '+(choice.pointLabel||'manual'))+'; '+(row.startingAbility?'Published starting ability':'Starting ability assumed: '+ability);
 return {name:f.name,item:row.item,nature:row.nature,ability,sp:points.join(' / '),move1:row.moves[0],move2:row.moves[1],move3:row.moves[2],move4:row.moves[3],notes:label+' | '+assumptions+' | Editable baseline, not a verified current copy of the tournament build.'};
}
async function loadFiles(shared,validation,cryptoImpl=globalThis.crypto){
 const {contentDigest,...body}=shared;
 if(!cryptoImpl?.subtle||typeof contentDigest!=='string')throw Error('Snapshot integrity check unavailable.');
 const bytes=await cryptoImpl.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));
 const actual=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 if(actual!==contentDigest)throw Error('Shared snapshot checksum mismatch.');
 return rows(shared,validation);
}
return {rows,makeBuild,loadFiles,valid};
});
