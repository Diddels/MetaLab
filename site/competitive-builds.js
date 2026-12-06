/* Read-only competitive evidence reader. Published feed and optional local import. */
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
// The server publishes only validated member observations, not the original
// provider response, private fields, ladder distributions or audit records.
const feedKind='metalab-competitive-feed';
const seasonStart=Date.parse('2026-12-02T02:00:00Z'),seasonEnd=Date.parse('2027-01-06T02:00:00Z');
async function loadFeed(feed,c,now=Date.now(),cryptoImpl=globalThis.crypto){
 const {contentDigest,...body}=feed||{};
 if(body.kind!==feedKind||body.schemaVersion!==1||body.regulation!=='M-D'||body.format!=='Doubles'||body.source!=='Limitless'||body.engineRevision!==enginePin||!Array.isArray(body.builds)||!body.builds.length||!Array.isArray(body.events)||
  typeof body.sourceDigest!=='string'||!/^([a-f0-9]{64})$/.test(body.sourceDigest)||!cryptoImpl?.subtle||!/^([a-f0-9]{64})$/.test(contentDigest||''))throw Error('Unsupported competitive feed.');
 const time=Date.parse(body.retrievedAt);
 if(!Number.isFinite(time)||time<seasonStart||time>now||now>=seasonEnd)throw Error('Competitive feed is outside the verified season.');
 const bytes=await cryptoImpl.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));
 if(Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')!==contentDigest)throw Error('Competitive feed checksum mismatch.');
 const events=new Map(),seen=new Set(),counts=new Map(),teams=new Map();
 for(const e of body.events){
  if(!/^[a-f0-9]{24}$/.test(e.id)||events.has(e.id)||!Number.isInteger(e.acceptedTeams)||e.acceptedTeams<1||!Number.isInteger(e.referenceTeams)||e.referenceTeams<0||e.referenceTeams>e.acceptedTeams)throw Error('Malformed competitive feed event.');
  events.set(e.id,e);
 }
 for(const r of body.builds){
  const k=[r.eventId,r.row,r.member].join('/'),teamKey=r.eventId+'/'+r.row;
  if(seen.has(k)||!events.has(r.eventId)||!Number.isInteger(r.row)||r.row<1||!Number.isInteger(r.member)||r.member<1||r.member>6||!accepted.has(r.level)||typeof r.recommended!=='boolean'||typeof r.topCandidate!=='boolean'||r.recommended&&!r.topCandidate||
   r.topCandidate&&!(Number.isInteger(r.placing)&&r.placing>=1&&r.placing<=20)||r.snapshot!==body.retrievedAt||
   r.sourceURL!=='https://play.limitlesstcg.com/tournament/'+r.eventId+'/details'||!r.event||!r.species||typeof r.item!=='string'||!Array.isArray(r.moves)||r.points!==null&&!valid(r.points))throw Error('Malformed competitive feed build.');
  seen.add(k);
  if(!teams.has(teamKey))teams.set(teamKey,{eventId:r.eventId,count:0,reference:r.recommended,placing:r.placing,candidate:r.topCandidate,level:r.level});
  const t=teams.get(teamKey);
  if(t.reference!==r.recommended||t.placing!==r.placing||t.candidate!==r.topCandidate||t.level!==r.level)throw Error('Inconsistent competitive feed team.');
  t.count++;
  makeBuild(r,{ability:c.abilityOptions(r.form)[0],points:[0,0,0,0,0,0],pointLabel:'validation only'},c);
 }
 for(const t of teams.values()){
  if(t.count!==6)throw Error('Incomplete competitive feed team.');
  const q=counts.get(t.eventId)||{acceptedTeams:0,referenceTeams:0};q.acceptedTeams++;if(t.reference)q.referenceTeams++;counts.set(t.eventId,q);
 }
 for(const e of events.values()){const q=counts.get(e.id);if(!q||q.acceptedTeams!==e.acceptedTeams||q.referenceTeams!==e.referenceTeams)throw Error('Competitive feed count mismatch.');}
 if(!body.builds.some(r=>r.recommended))throw Error('No reviewed reference builds.');
 return body.builds;
}
return {rows,makeBuild,loadFiles,loadFeed,valid,feedKind};
});
