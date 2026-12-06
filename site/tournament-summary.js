/* Compact, independently checksummed summary of an already validated feed.
 * Never interprets accepted-sheet usage as the usage of all entrants. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MetaLabTournamentSummary=api;})(typeof globalThis==='object'?globalThis:this,()=>{
'use strict';
const KIND='metalab-tournament-summary',START=Date.parse('2026-12-02T02:00:00Z'),END=Date.parse('2027-01-06T02:00:00Z');
const hashOK=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const idOK=x=>typeof x==='string'&&/^[a-f0-9]{24}$/.test(x);
const label=x=>typeof x==='string'&&x.trim()&&x.length<=200&&!/[\x00-\x1f\x7f]/.test(x);
const dateOK=(s,now)=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&Date.parse(s)>=START&&Date.parse(s)<=now;
async function digest(body,cryptoImpl=globalThis.crypto){
 if(!cryptoImpl?.subtle)throw Error('Summary integrity check unavailable.');
 const b=await cryptoImpl.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));
 return Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
}
async function fromFeed(feed,cryptoImpl=globalThis.crypto){
 // Caller must run the full competitive-feed validator first.
 const events=[];
 for(const e of feed.events){
  const rows=feed.builds.filter(r=>r.eventId===e.id),teams=new Map(),usage=new Map();
  for(const r of rows){
   const t=teams.get(r.row)||{placing:r.placing,species:new Set(),forms:[]};
   if(t.species.has(r.species))throw Error('Duplicate species in summary team');
   t.species.add(r.species);t.forms.push(r.form);teams.set(r.row,t);
   usage.set(r.species,(usage.get(r.species)||0)+1);
  }
  if(teams.size!==e.acceptedTeams||[...teams.values()].some(t=>t.forms.length!==6))throw Error('Summary coverage mismatch');
  const winners=[...teams.values()].filter(t=>t.placing===1);
  events.push({id:e.id,title:e.title||rows[0]?.event,date:e.date||rows[0]?.date,players:e.reportedPlayers??null,acceptedTeams:e.acceptedTeams,referenceTeams:e.referenceTeams,
   usage:[...usage.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,3).map(([species,count])=>({species,count})),
   winningTeam:winners.length===1?winners[0].forms:null});
 }
 const body={kind:KIND,schemaVersion:1,source:'Limitless',regulation:'M-D',format:'Doubles',retrievedAt:feed.retrievedAt,sourceDigest:feed.contentDigest,events};
 return {...body,contentDigest:await digest(body,cryptoImpl)};
}
async function load(summary,now=Date.now(),cryptoImpl=globalThis.crypto){
 const {contentDigest,...body}=summary||{},ts=Date.parse(body.retrievedAt);
 if(body.kind!==KIND||body.schemaVersion!==1||body.source!=='Limitless'||body.regulation!=='M-D'||body.format!=='Doubles'||!hashOK(body.sourceDigest)||!hashOK(contentDigest)||!dateOK(body.retrievedAt,now)||now>=END||!Array.isArray(body.events)||!body.events.length||body.events.length>1000)throw Error('Unsupported or expired tournament summary.');
 if(await digest(body,cryptoImpl)!==contentDigest)throw Error('Tournament summary checksum mismatch.');
 const seen=new Set();
 for(const e of body.events){
  if(!idOK(e.id)||seen.has(e.id)||!label(e.title)||!dateOK(e.date,ts)||!Number.isInteger(e.acceptedTeams)||e.acceptedTeams<1||
   e.players!==null&&(!Number.isInteger(e.players)||e.players<e.acceptedTeams)||!Number.isInteger(e.referenceTeams)||e.referenceTeams<0||e.referenceTeams>Math.min(20,e.acceptedTeams)||
   !Array.isArray(e.usage)||e.usage.length!==3||new Set(e.usage.map(u=>u.species)).size!==3||e.usage.some((u,i)=>!label(u.species)||!Number.isInteger(u.count)||u.count<1||u.count>e.acceptedTeams||i>0&&u.count>e.usage[i-1].count)||
   e.winningTeam!==null&&(!Array.isArray(e.winningTeam)||e.winningTeam.length!==6||!e.winningTeam.every(label)))throw Error('Malformed tournament summary event.');
  seen.add(e.id);
 }
 return body;
}
return {fromFeed,load,digest};
});
