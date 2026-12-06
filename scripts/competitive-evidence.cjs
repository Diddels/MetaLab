'use strict';
// Preserve provenance and unknown values; never turn marginal distributions
// into an observed set or replace a missing SP spread with a guessed one.
const key=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const STATS=['hp','atk','def','spa','spd','spe'];
const START=Date.parse('2026-12-02T02:00:00Z'),END=Date.parse('2027-03-03T02:00:00Z');
const KICKOFF='6b0dab6ee0b5cca158bc0c77';
const official='https://news.pokemon-home.com/en/page/878.html';
const kickoffURL='https://play.limitlesstcg.com/tournament/'+KICKOFF+'/details';
// Explicitly reviewed organizer rules and the provider's completed event list.
// Other mismatched-format events still require individual review.
const spotlight=require('../site/tournament-spotlight.js');
const reviewedEvents=Object.freeze({
 ...Object.fromEntries(spotlight.events.filter(e=>['6b101d30ada8eea1c94d7699','6b0a89e0e0b5cca158bbf696','6aff0e979c256f7bbd23ff05','6ad7442e8a8383117e3efee1'].includes(e.id)).map(e=>[e.id,{title:e.providerTitle,completed:true,completionURL:'https://play.limitlesstcg.com/tournaments/completed?game=VGC&page='+e.completionPage}])),
 [KICKOFF]:{title:'rvgcregulationmdkickoffcup',completed:false},
 '6b0b8345e0b5cca158bbfe37':{title:'covertcloakchampions1',completed:true},
 '6ac968ba115c12b73a5a00f5':{title:'regmdcrownfightbo3tour93',completed:true},
 '6ad8f1978a8383117e3f0c28':{title:'alpenseetourregmd86',completed:true,completionURL:'https://play.limitlesstcg.com/tournament/6ad8f1978a8383117e3f0c28/standings'}
});
const completedEvidence='https://play.limitlesstcg.com/tournaments/completed?game=VGC&page=1';
function text(v){return typeof v==='string'&&v.trim()?v.trim():null;}
function named(v){return text(v)||text(v?.name);}
function integer(v){return Number.isInteger(v)&&v>=0?v:null;}
function validDate(v){return typeof v==='string'&&Number.isFinite(Date.parse(v));}
function points(v){
 if(!v||typeof v!=='object')return null;
 const a=Array.isArray(v)?v:STATS.map(k=>v[k]);
 return a.length===6&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=32)&&a.reduce((x,y)=>x+y,0)<=66?Object.fromEntries(STATS.map((k,i)=>[k,a[i]])):null;
}
function parsePaste(paste){
 return paste.trim().split(/\r?\n\s*\r?\n/).map(block=>{
  const [head,...lines]=block.split(/\r?\n/).map(s=>s.trim());
  let [species,item]=head.split(' @ ');species=species.replace(/\s+\([MF]\)$/,'');
  const nickname=species.match(/\(([^()]+)\)$/);if(nickname)species=nickname[1];
  const p={species,item:item??null,moves:[]};
  for(const line of lines){
   if(line.startsWith('Ability: '))p.ability=line.slice(9);
   else if(line.endsWith(' Nature'))p.nature=line.slice(0,-7);
   else if(line.startsWith('- '))p.moves.push(line.slice(2));
   else if(/^(?:SPs?|Stat Points): /i.test(line)){
    const parts=line.split(': ')[1].split(' / '),sp=Object.fromEntries(STATS.map(k=>[k,0])),seen=new Set();let ok=true;
    for(const part of parts){const m=part.match(/^(\d+)\s+(HP|Atk|Def|SpA|SpD|Spe)$/i);if(!m||seen.has(key(m[2]))){ok=false;break;}seen.add(key(m[2]));sp[key(m[2])]=Number(m[1]);}
    p.statPoints=ok?sp:{invalid:true};
   }
   // EV lines are intentionally not interpreted without explicit unit evidence.
  }
  return p;
 });
}
function teamArray(deck){
 if(typeof deck==='string')return parsePaste(deck);
 if(Array.isArray(deck))return deck;
 if(deck&&typeof deck==='object'){
  for(const k of ['pokemon','team','list','paste'])if(Array.isArray(deck[k])||typeof deck[k]==='string')return teamArray(deck[k]);
 }
 return null;
}
// Provider spellings confirmed in the research branch field.cjs.
const providerAliases=Object.freeze({
 'Eternal Flower Floette':'Floette-Eternal','Indeedee ♀':'Indeedee-F','Basculegion ♀':'Basculegion-F',
 'Tatsugiri Droopy Form':'Tatsugiri-Droopy','Tatsugiri Stretchy Form':'Tatsugiri-Stretchy',
 'Heat Rotom':'Rotom-Heat','Wash Rotom':'Rotom-Wash','Mow Rotom':'Rotom-Mow'
});
function resolveSpecies(name,c){
 if(!name)return null;
 name=Object.hasOwn(providerAliases,name)?providerAliases[name]:name;
 const regional=name.match(/^(Alolan|Galarian|Hisuian|Paldean)\s+(.+)$/i);
 if(regional){const suffix={alolan:'Alola',galarian:'Galar',hisuian:'Hisui',paldean:'Paldea'}[key(regional[1])];name=regional[2]+'-'+suffix;}
 return c.exactForm(name)||c.forms.find(f=>key(f.name)===key(name))||null;
}
function normalizeMember(raw,c){
 const p=typeof raw==='string'?{species:raw}:raw||{};
 const sourceName=named(p.species)||named(p.pokemon)||named(p.name);
 const f=resolveSpecies(sourceName,c),issues=[];
 if(!f)issues.push('unresolved species/form');
 const submittedItem=named(p.item??p.heldItem),none=p.item===''||key(submittedItem)==='noitem'||key(submittedItem)==='none';
 const item=none?'':submittedItem?c.canonicalItem(submittedItem)||null:null;
 if(submittedItem&&!none&&!item)issues.push('unknown item');
 if(item&&f&&!c.availableItems(f.name).includes(item))issues.push('incompatible item');
 const possibleMega=f&&item?c.itemForms(f.name).filter(m=>key(m.stone)===key(item)):[];
 const mega=f?.stone&&key(f.stone)===key(item)?f:possibleMega.length===1?possibleMega[0]:null;
 if(f?.stone&&!mega)issues.push('Mega form without matching stone');
 if(possibleMega.length>1&&!mega)issues.push('ambiguous Mega form');
 const start=f?c.preMegaName(f.name):null;
 const submittedAbility=named(p.ability),submittedNature=named(p.nature);
 const ability=start&&submittedAbility?c.abilityOptions(start).find(a=>key(a)===key(submittedAbility))||submittedAbility:submittedAbility;
 const nature=submittedNature?c.natureName(submittedNature)||submittedNature:null;
 if(ability&&start&&!c.abilityOptions(start).some(a=>key(a)===key(ability)))issues.push('unverified starting ability');
 if(nature&&!c.natureName(nature))issues.push('unknown nature');
 // Limitless VGC sheets use attacks, not moves. Keep the published item/move package intact.
 const rawMoves=Array.isArray(p.attacks)?p.attacks:Array.isArray(p.moves)?p.moves:[];
 if(Array.isArray(p.attacks)&&Array.isArray(p.moves)&&JSON.stringify(p.attacks.map(x=>key(named(x))))!==JSON.stringify(p.moves.map(x=>key(named(x)))))issues.push('conflicting submitted moves');
 const moves=rawMoves.map(named).filter(Boolean).map(n=>c.moveInfo(n)?.name||n);
 if(moves.length!==rawMoves.length||moves.length>4||new Set(moves.map(key)).size!==moves.length)issues.push('invalid or duplicate moves');
 if(start&&moves.some(m=>!c.learnableMoves(start).some(n=>key(n)===key(m))))issues.push('unlearnable move');
 if(item==='Assault Vest'&&moves.some(m=>c.moveInfo(m)?.category==='status'))issues.push('Assault Vest with status move');
 const sp=p.statPoints??p.sp;
 const statPoints=points(sp);
 if(sp!=null&&!statPoints)issues.push('invalid Stat Points');
 return {submittedSpecies:sourceName,species:start,megaCandidate:mega?.name||null,megaEvidence:mega?'matching submitted stone':null,
  item,submittedItem,ability,nature,moves,statPoints,spreadStatus:statPoints?'published':'unknown',
  issues,completeSet:!!(start&&item!==null&&ability&&nature&&moves.length===4&&!issues.length)};
}
function eventMetadata(details,now=Date.now(),verifiedFormats=new Set()){
 if(!details||!text(details.id)||!text(details.name)||!validDate(details.date))throw Error('Missing tournament identity');
 const date=Date.parse(details.date);if(date<START||date>=END||date>now)throw Error('Outside M-D window');
 if(details.isPublic!==true)throw Error('Event not explicitly public');
 if(details.decklists!==true)throw Error('Open teamlist submission unavailable');
 if(/off.?meta|monotype|draft|banlist|no restrictions|random|cheese/i.test(details.name)||details.bannedCards?.length||details.specialRules?.length)throw Error('Custom rules require manual review');
 const explicit=/(?:reg(?:ulation)?(?:\s+set)?\s*)?m[-\s]?d\b/i.test(details.name);
 const declared=key(details.format);
 const matchedFormat=['md','regmd','championsregmd','regulationsetmd'].includes(declared)||verifiedFormats.has(String(details.game)+':'+String(details.format));
 const review=reviewedEvents[details.id];
 const approved=!!review&&key(details.name)===review.title;
 if(review&&!approved)throw Error('Reviewed event title mismatch');
 if(!approved&&!matchedFormat)throw Error('Unconfirmed M-D format; require verified event override');
 if(!approved&&/\bm[-\s]?[abc]\b/i.test(details.name))throw Error('Conflicting regulation in event title');
 if(!approved&&!explicit&&!matchedFormat)throw Error('M-D unconfirmed');
 if(!approved&&!['vgc','champions','pokemonchampions'].includes(key(details.game)))throw Error('Unrecognized tournament game');
 const providerFinal=details.finished===true||['finished','completed'].includes(key(details.status));
 const providerUnfinished=details.finished===false||['ongoing','running','upcoming','pending','cancelled','canceled','inprogress','registration'].includes(key(details.status));
 const final=!providerUnfinished&&(providerFinal||approved&&review.completed===true);
 return {id:details.id,title:details.name,date:details.date,regulation:'M-D',format:'Doubles',providerFormat:details.format??null,
  source:'Limitless',sourceURL:'https://play.limitlesstcg.com/tournament/'+details.id+'/details',
  regulationEvidence:approved?'https://play.limitlesstcg.com/tournament/'+details.id+'/details':official,formatConflict:!matchedFormat,
  reportedPlayers:integer(details.players),completion:final?'provider-confirmed-final':'provisional',completionEvidence:final?(providerFinal?'API completion status':review?.completionURL||completedEvidence):null,final};
}
function normalizeStandings(event,rows,c){
 if(!Array.isArray(rows))throw Error('Unexpected standings response');
 const players=[],seen=new Set();
 for(const p of rows){
  const pid=text(p?.player);
  if(!pid||seen.has(pid))throw Error('Missing or duplicate entrant ID');
  seen.add(pid);
  const raw=teamArray(p.decklist),members=raw?raw.map(x=>normalizeMember(x,c)):[];
  const issues=[];
  if(members.length!==6)issues.push('six published members unavailable');
  if(members.some(m=>!m.species||m.issues.length))issues.push('member validation needs review');
  const families=members.filter(m=>m.species).map(m=>c.familyKey(m.species));
  if(new Set(families).size!==families.length)issues.push('duplicate species family');
  const items=members.map(m=>m.item).filter(Boolean).map(key);
  if(new Set(items).size!==items.length)issues.push('duplicate held item');
  const placing=integer(p.placing)>0?p.placing:null;
  players.push({entrant:pid,placing,record:Object.fromEntries(['wins','losses','ties'].map(k=>[k,integer(p.record?.[k])])),drop:integer(p.drop),
    members,issues,usable:members.length===6&&!issues.length&&members.every(m=>m.completeSet)});
 }
 const top=players.filter(p=>p.placing!==null&&p.placing<=20).sort((a,b)=>a.placing-b.placing||a.entrant.localeCompare(b.entrant));
 const finalRefs=event.final?top.filter(p=>p.usable).map(p=>p.entrant):[];
 const count=players.filter(p=>p.members.length===6).length;
 const issueCounts={};const note=k=>{issueCounts[k]=(issueCounts[k]||0)+1;};
 for(const p of players){for(const i of p.issues)note(i);for(const m of p.members){for(const i of m.issues)note(i);if(m.moves.length!==4)note('missing four moves');if(m.item===null)note('missing or unknown item');if(!m.ability)note('missing ability');if(!m.nature)note('missing nature');}}
 return {...event,players,coverage:{standings:players.length,publishedSix:count,validatedSets:players.filter(p=>p.usable).length,
  missingSix:players.length-count,reportedPlayers:event.reportedPlayers,issueCounts},top20:top.map(p=>p.entrant),referenceEntrants:finalRefs,
  referenceStatus:event.final?'final-ranked-eligible-only':'provisional-not-training-reference'};
}
function normalizeLadder(payload,c,now=Date.now()){
 if(payload?.version!==1||key(payload.season)!=='m9'||key(payload.format)!=='doubles'||!validDate(payload.capturedAt)||Date.parse(payload.capturedAt)<START||Date.parse(payload.capturedAt)>now||Date.parse(payload.capturedAt)>=Date.parse('2027-01-06T02:00:00Z')||!Array.isArray(payload.entries))throw Error('Wrong or unknown ladder version, season, format or timestamp');
 const seen=new Set(),ranks=new Set(),entries=[];
 const distributions=(arr,validate)=>Array.isArray(arr)?arr.flatMap(x=>{const n=named(x?.name),pct=x?.percent;return n&&(pct===null||typeof pct==='number'&&pct>=0&&pct<=100)&&validate(n)?[{name:n,percent:pct}]:[];}):[];
 for(const e of payload.entries){
  const f=resolveSpecies(e.name,c);if(!f||e.confidence?.formGuessed||e.confidence?.identifiedByElimination)continue;
  if(seen.has(f.name)||ranks.has(e.rank)||!Number.isInteger(e.rank)||e.rank<1)throw Error('Duplicate or invalid ladder entry');
  seen.add(f.name);ranks.add(e.rank);
  const spreads=Array.isArray(e.spreads)?e.spreads.flatMap(s=>{const sp=points(s.statPoints);return sp&&typeof s.percent==='number'&&s.percent>=0&&s.percent<=100?[{statPoints:sp,percent:s.percent}]:[];}):[];
  entries.push({species:f.name,rank:e.rank,items:distributions(e.items,n=>!!c.canonicalItem(n)||['none','noitem'].includes(key(n))),
   natures:distributions(e.natures,n=>!!c.natureName(n)),abilities:distributions(e.abilities,n=>c.abilityOptions(f.name).concat(c.megaAbilities(f.name)).some(a=>key(a)===key(n))),
   moves:distributions(e.moves,n=>!!c.moveInfo(n)&&c.learnableMoves(f.name).some(m=>key(m)===key(n))),spreads,
   teammates:distributions(e.teammates,()=>true)});
 }
 if(!entries.length)throw Error('No recognized ladder entries');
 return {source:'MetaRoll',sourceURL:'https://metaroll.app',population:'in-game-ranked-doubles',regulation:'M-D',season:'M-9',capturedAt:payload.capturedAt,
  jointSets:false,notes:'Independent marginal distributions, not complete observed builds. No rating breakdown or species usage percentages inferred.',
  entries,coverage:{reported:payload.entries.length,recognized:entries.length}};
}
// A reusable benchmark index. Separate populations and retain denominators.
function benchmarkIndex(events,ladder){
 const index=new Map(),get=name=>{
  if(!index.has(name))index.set(name,{species:name,finalTop20:[],otherFinal:[],provisional:[],ladderMarginals:null});
  return index.get(name);
 };
 for(const e of events){
  const refs=new Set(e.referenceEntrants);
  for(const p of e.players){
   if(!p.usable)continue;
   const bucket=e.final?(refs.has(p.entrant)?'finalTop20':'otherFinal'):'provisional';
   for(const m of p.members){
    const row={eventId:e.id,entrant:p.entrant,placing:p.placing,sourceURL:e.sourceURL,
     item:m.item,nature:m.nature,ability:m.ability,moves:m.moves.slice(),statPoints:m.statPoints,spreadStatus:m.spreadStatus,megaCandidate:m.megaCandidate};
    get(m.species)[bucket].push(row);
   }
  }
 }
 for(const e of ladder?.entries||[])get(e.species).ladderMarginals={source:ladder.source,sourceURL:ladder.sourceURL,capturedAt:ladder.capturedAt,
  rank:e.rank,items:e.items,natures:e.natures,spreads:e.spreads,moves:e.moves,abilities:e.abilities,jointSets:false};
 return [...index.values()].sort((a,b)=>a.species.localeCompare(b.species));
}
module.exports={points,parsePaste,teamArray,normalizeMember,eventMetadata,normalizeStandings,normalizeLadder,benchmarkIndex,KICKOFF,reviewedEvents};
