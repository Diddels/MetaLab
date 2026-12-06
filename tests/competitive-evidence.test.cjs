'use strict';
const assert=require('node:assert/strict');
const {loadCatalogue}=require('../scripts/evidence-catalogue.cjs');
const {points,parsePaste,normalizeMember,eventMetadata,normalizeStandings,normalizeLadder,benchmarkIndex,KICKOFF}=require('../scripts/competitive-evidence.cjs');
const c=loadCatalogue(),now=Date.parse('2026-12-05T12:00:00Z');
const p={species:'Rillaboom',item:'Assault Vest',ability:'Grassy Surge',nature:'Adamant',moves:['Fake Out','Wood Hammer','Grassy Glide','U-turn']};
const r=normalizeMember(p,c);assert.equal(r.completeSet,true,r.issues.join(','));
assert.equal(r.statPoints,null);assert.equal(r.spreadStatus,'unknown');
assert.equal(normalizeMember({...p,statPoints:{hp:2,atk:32,def:0,spa:0,spd:0,spe:32}},c).spreadStatus,'published');
assert.equal(normalizeMember({...p,evs:{hp:2,atk:32,spe:32}},c).statPoints,null,'Ambiguous EV unit must not become observed SP');
assert.equal(points([0,252,0,0,0,252]),null);
assert.equal(points([32,32,3,0,0,0]),null);
assert.equal(normalizeMember({...p,moves:['Fake Out','Wood Hammer','Grassy Glide','Protect']},c).completeSet,false);
assert.equal(normalizeMember({...p,item:'invented item'},c).completeSet,false);
const heat={species:'Heatran',item:'Heatranite',ability:'Flash Fire',nature:'Modest',moves:['Protect','Heat Wave','Earth Power','Magma Storm']};
const h=normalizeMember(heat,c);assert.equal(h.species,'Heatran');assert.equal(h.megaCandidate,'Heatran-Mega');assert.equal(h.ability,'Flash Fire');
const paste=parsePaste('Rillaboom @ Assault Vest\nAbility: Grassy Surge\nAdamant Nature\nSPs: 2 HP / 32 Atk / 32 Spe\n- Fake Out\n- Wood Hammer\n- Grassy Glide\n- U-turn');
assert.equal(normalizeMember(paste[0],c).statPoints.spe,32);
assert.equal(normalizeMember(parsePaste('Rillaboom\nEVs: 252 Atk / 252 Spe')[0],c).statPoints,null);
const d={id:KICKOFF,name:'r/VGC Regulation M-D Kickoff Cup',date:'2026-12-04T18:00:00Z',game:'VGC',format:'M-C',players:25,isPublic:true,decklists:true};
const provisional=eventMetadata(d,now);assert.equal(provisional.formatConflict,true);assert.equal(provisional.final,false);
assert.throws(()=>eventMetadata({...d,id:'another-event'},now),/Unconfirmed/);
assert.throws(()=>eventMetadata({...d,date:'2026-06-18T18:00:00Z'},now),/Outside/);
assert.throws(()=>eventMetadata({...d,isPublic:false},now),/public/);
assert.throws(()=>eventMetadata({...d,bannedCards:['Rillaboom']},now),/Custom/);
// Synthetic fixture, NOT a reported competitive team or a live dataset.
const full=[p,heat,
 {species:'Ninetales-Alola',item:'Light Clay',ability:'Snow Warning',nature:'Timid',moves:['Protect','Blizzard','Aurora Veil','Encore']},
 {species:'Gholdengo',item:'Choice Specs',ability:'Good as Gold',nature:'Modest',moves:['Make It Rain','Shadow Ball','Thunderbolt','Trick']},
 {species:'Garchomp',item:'Garchompite Z',ability:'Rough Skin',nature:'Modest',moves:['Protect','Earth Power','Draco Meteor','Power Gem']},
 {species:'Regieleki',item:'Life Orb',ability:'Transistor',nature:'Rash',moves:['Protect','Thunderbolt','Volt Switch','Wild Charge']}];
const rows=Array.from({length:25},(_,i)=>({player:'fixture-'+i,placing:i+1,record:{wins:3,losses:1,ties:0},decklist:i===0?null:{pokemon:full}}));
const a=normalizeStandings(provisional,rows,c);
assert.equal(a.players.length,25);assert.equal(a.coverage.publishedSix,24);assert.equal(a.top20.length,20);assert.equal(a.referenceEntrants.length,0);
const b=normalizeStandings(eventMetadata({...d,status:'finished'},now),rows,c);
assert.ok(b.referenceEntrants.length>0,JSON.stringify(b.players[1]));
assert.ok(!b.referenceEntrants.includes('fixture-0'));assert.ok(!b.referenceEntrants.includes('fixture-20'));assert.equal(b.referenceEntrants.length,19);
assert.throws(()=>normalizeStandings(provisional,[rows[0],rows[0]],c),/duplicate/);
assert.equal(normalizeStandings(provisional,[{...rows[1],decklist:{pokemon:[p,p,p,p,p,p]}}],c).players[0].usable,false);
const raw={version:1,season:'M-9',format:'doubles',capturedAt:'2026-12-04T12:00:00Z',entries:[{name:'Rillaboom',rank:1,items:[{name:'Assault Vest',percent:40}],natures:[{name:'Adamant',percent:50}],spreads:[{statPoints:{hp:2,atk:32,def:0,spa:0,spd:0,spe:32},percent:20}],teammates:[{name:'Sneasler',percent:null}]}]};
const ladder=normalizeLadder(raw,c,now);assert.equal(ladder.jointSets,false);assert.equal(ladder.entries[0].spreads[0].statPoints.atk,32);assert.equal(ladder.entries[0].teammates[0].percent,null);assert.equal(ladder.entries[0].spreads[0].nature,undefined);
assert.throws(()=>normalizeLadder({...raw,season:'M-8'},c,now),/season/);
assert.throws(()=>normalizeLadder({...raw,format:'singles'},c,now),/format/);
console.log('Competitive evidence QA passed: catalogue validation, unknown spreads, Mega eligibility, regulation isolation, all entrants, top-20 selection and independent ladder distributions.');
const index=benchmarkIndex([a,b],ladder).find(x=>x.species==='Rillaboom');
assert.equal(index.finalTop20.length,19);
assert.equal(index.otherFinal.length,5);
assert.equal(index.provisional.length,24);
assert.equal(index.finalTop20[0].statPoints,null);
assert.equal(index.ladderMarginals.jointSets,false);
assert.equal(index.ladderMarginals.spreads[0].statPoints.atk,32);
assert.equal(index.finalTop20[0].spreadStatus,'unknown','Ladder marginals must never fill tournament sheet');
assert.equal(eventMetadata({...d,id:'verified',name:'Standard Regulation M-D event',format:'CH_MD'},now,new Set(['VGC:CH_MD'])).formatConflict,false);
console.log('Benchmark index separation QA passed.');

// A provider refusal is not an empty tournament, and does not erase the
// independently fetched ladder. Keep the failing endpoint and reason.
const {collect,fetchJSON}=require('../scripts/collect-evidence.cjs');
(async()=>{
 const url='https://play.limitlesstcg.com/api/tournaments/'+KICKOFF+'/details';
 let rejection;
 try{await fetchJSON(url,async()=>({ok:false,status:400,text:async()=>JSON.stringify({error:'Tournament not completed'})}));}
 catch(e){rejection=e;}
 assert.equal(rejection.httpStatus,400);
 assert.ok(rejection.message.includes('/details'));
 assert.ok(rejection.message.includes('Tournament not completed'));
 const partial=await collect({catalogue:c,now,fetcher:async u=>{
  if(u.includes('limitlesstcg.com'))throw rejection;
  return raw;
 }});
 assert.equal(partial.events.length,0);
 assert.equal(partial.readiness.kickoff,'unavailable');
 assert.equal(partial.readiness.ladder,'available');
 assert.equal(partial.readiness.finalReferenceTeams,0);
 assert.equal(partial.errors[0].stage,'details');
 assert.equal(partial.errors[0].httpStatus,400);
 assert.equal(partial.benchmarkIndex[0].finalTop20.length,0);
 console.log('Provider failure isolation QA passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Completed listing and organizer rules have been checked for these exact IDs.
const covert={...d,id:'6b0b8345e0b5cca158bbfe37',name:'Covert Cloak Champions #1',players:151};
const crown={...d,id:'6ac968ba115c12b73a5a00f5',name:'REG. M-D|👑CROWN FIGHT Bo3 TOUR #93👑',format:'CUSTOM',players:77};
for(const reviewed of [covert,crown]){
 const event=eventMetadata(reviewed,now);
 assert.equal(event.final,true);assert.ok(event.completionEvidence.includes('/completed'));
 assert.equal(eventMetadata({...reviewed,status:'ongoing'},now).final,false);
 assert.throws(()=>eventMetadata({...reviewed,name:'Different event'},now),/title mismatch/);
}
console.log('Reviewed completed event QA passed.');

// Regression for the actual provider shape identified in Codex's field.cjs.
// Fixture uses synthetic builds; it is not an observed tournament roster.
const apiMember=({species,moves,...rest})=>({name:species,attacks:moves,...rest});
const apiRows=rows.map(row=>({...row,decklist:row.decklist?row.decklist.pokemon.map(apiMember):null}));
const actualShape=normalizeStandings(eventMetadata({...d,status:'finished'},now),apiRows,c);
assert.equal(actualShape.coverage.validatedSets,24);
assert.equal(actualShape.referenceEntrants.length,19);
assert.equal(actualShape.players[1].members[0].moves.join('|'),p.moves.join('|'));
assert.equal(actualShape.players[1].members[0].statPoints,null);
assert.equal(normalizeMember({...apiMember(p),moves:['Protect']},c).completeSet,false);
assert.ok(normalizeMember({...apiMember(p),attacks:['Fake Out','Wood Hammer','Grassy Glide','Protect']},c).issues.includes('Assault Vest with status move'));
assert.equal(normalizeMember({...apiMember(full[2]),name:'Alolan Ninetales'},c).species,'Ninetales-Alola');
assert.equal(normalizeMember({name:'Eternal Flower Floette'},c).species,'Floette-Eternal');
assert.equal(normalizeMember({name:'Indeedee ♀'},c).species,'Indeedee-F');
assert.equal(normalizeMember({name:'Basculegion ♀'},c).species,'Basculegion-F');
assert.equal(normalizeMember({name:'Wash Rotom'},c).species,'Rotom-Wash');
assert.equal(normalizeMember({name:'Tatsugiri Droopy Form'},c).species,'Tatsugiri-Droopy');
const alpensee=eventMetadata({...d,id:'6ad8f1978a8383117e3f0c28',name:'Alpensee Tour (Reg M-D) #86'},now);
assert.equal(alpensee.final,true);
assert.ok(alpensee.completionEvidence.endsWith('/standings'));
console.log('Limitless attacks schema and reviewed Alpensee QA passed.');

// Shared contract retains quarantined rows, preserves joint sets and unknown SP,
// omits entrant names and never silently promotes missing top-20 placements.
const {audit,share}=require('../scripts/shared-evidence.cjs');
const badRows=apiRows.map((row,i)=>i===1?{...row,decklist:row.decklist.map((m,j)=>j===0?{...m,ability:'Intimidate',attacks:['Fake Out','Wood Hammer','Grassy Glide','Spore']}:m)}:row);
const audited=normalizeStandings(eventMetadata({...d,status:'finished'},now),badRows,c);
const source={schemaVersion:1,regulation:'M-D',format:'Doubles',retrievedAt:new Date(now).toISOString(),events:[audited],ladder,errors:[{source:'Limitless',id:'unavailable',error:'private text excluded',httpStatus:400}]};
const frozen=JSON.stringify(source),report=audit(source,c),shared=share(source);
assert.equal(report.teams,25);assert.equal(report.excluded,2);assert.equal(report.topExcluded,2);
assert.ok(report.groups.some(x=>x.issue==='unverified starting ability'&&x.species==='Rillaboom'&&x.expectedStartingAbilities.includes('Grassy Surge')&&x.top20Count===1));
assert.ok(report.groups.some(x=>x.issue==='unlearnable move'&&x.moves.includes('Spore')));
assert.equal(shared.events[0].teams.length,25);
assert.equal(shared.events[0].teams.filter(x=>x.reference).length,18);
assert.equal(shared.events[0].teams[1].validation,'quarantined');
assert.equal(shared.events[0].teams[20].reference,false);
assert.equal(shared.events[0].teams[2].members[0].statPoints,null);
assert.equal(shared.events[0].teams[2].members[0].item,'Assault Vest');
assert.equal(shared.events[0].teams[2].members[0].moves.join('|'),p.moves.join('|'));
assert.equal(shared.ladder.jointSets,false);
assert.ok(!JSON.stringify(shared).includes('fixture-'));
assert.ok(!JSON.stringify(shared).includes('private text excluded'));
assert.equal(shared.contentDigest,share(source).contentDigest);
assert.equal(JSON.stringify(source),frozen);
assert.throws(()=>share({...source,events:[audited,audited]}),/duplicate/);
assert.throws(()=>share({...source,regulation:'M-C'}),/Unsupported/);
const provisionalSnapshot=share({...source,events:[a]});assert.equal(provisionalSnapshot.events[0].teams.filter(x=>x.reference).length,0);
console.log('Shared evidence QA passed: quarantined rows, source-linked joint sets, unknown SP, privacy, digest and regulation isolation.');

// Unit test the evidence classification independently of the real pinned
// validator. These stubs are not legality evidence; the CI live step runs it.
const {crossCheck,evaluate}=require('../scripts/validate-evidence.cjs');
const good=shared.events[0].teams[2];
const pass=()=>[];
assert.equal(crossCheck(good,c,pass).level,'competitive-evidence');
const fullPoints={...good,members:good.members.map(m=>({...m,statPoints:{hp:32,atk:0,def:0,spa:0,spd:2,spe:32},spreadStatus:'published'}))};
assert.equal(crossCheck(fullPoints,c,pass).level,'battle-ready');
assert.equal(crossCheck(good,c,()=>['hypothetical mismatch']).level,'requires-review');
const megaRows=apiRows.map((row,i)=>i===1?{...row,decklist:row.decklist.map((m,j)=>j===1?{...m,ability:'Water Compaction'}:m)}:row);
const megaEvent=normalizeStandings(eventMetadata({...d,status:'finished'},now),megaRows,c);
const megaTeam=share({...source,events:[megaEvent]}).events[0].teams[1];
assert.equal(megaTeam.validation,'quarantined');
const frozenMega=JSON.stringify(megaTeam);
const megaCheck=crossCheck(megaTeam,c,sets=>{
 assert.ok(sets[1].ability!=='Water Compaction');
 assert.equal(sets[1].evs.hp,0);
 return [];
});
assert.equal(megaCheck.level,'competitive-evidence');
assert.equal(megaCheck.memberEvidence[1].startingAbility,null);
assert.equal(megaCheck.memberEvidence[1].megaAbility,'Water Compaction');
assert.equal(megaCheck.memberEvidence[1].megaAbilityStatus,'submitted-post-mega');
assert.equal(JSON.stringify(megaTeam),frozenMega);
assert.equal(crossCheck(shared.events[0].teams[1],c,pass).level,'requires-review');
assert.equal(crossCheck({...good,issues:['duplicate held item']},c,()=>['Item Clause: duplicate item']).level,'rule-conflict');
assert.equal(crossCheck({...good,issues:['duplicate held item']},c,pass).level,'requires-review');
assert.equal(crossCheck({...good,members:[]},c,pass).legality,'not-testable');
const evalResult=evaluate(shared,c,pass);
assert.equal(evalResult.sourceDigest,shared.contentDigest);
assert.equal(evalResult.top20['competitive-evidence'],18);
assert.equal(evalResult.top20['requires-review'],2);
assert.throws(()=>evaluate({...shared,regulation:'M-C'},c,pass),/Invalid shared evidence/);
assert.throws(()=>evaluate({...shared,retrievedAt:'tampered'},c,pass),/Invalid shared evidence/);
console.log('Multi-level evidence QA passed: Mega-only ability, unknown points, unresolved fields, conflict, digest and non-mutation.');

// Browser reader consumes the same contract as research. The validator stub
// here tests the adapter, not game legality (live CI separately runs Showdown).
const picker=require('../site/competitive-builds.js');
const loaded=picker.rows(shared,evalResult);
assert.equal(loaded.length,23*6);
assert.equal(loaded[0].recommended,true);
const rilla=loaded.find(r=>r.species==='Rillaboom');
assert.equal(rilla.points,null);
assert.throws(()=>picker.makeBuild(rilla,{},c),/Stat Points/);
const patch=picker.makeBuild(rilla,{points:[2,32,0,0,0,32],pointLabel:'estimated physical'},c);
assert.equal(patch.item,'Assault Vest');
assert.equal(patch.move4,'U-turn');
assert.equal(patch.sp,'2 / 32 / 0 / 0 / 0 / 32');
assert.ok(patch.notes.includes('SP assumption: estimated physical'));
const megaShared=share({...source,events:[megaEvent]});
const megaResults=evaluate(megaShared,c,pass);
const megaRow=picker.rows(megaShared,megaResults).find(x=>x.species==='Heatran'&&x.startingAbility===null);
assert.ok(megaRow);assert.throws(()=>picker.makeBuild(megaRow,{points:[2,0,0,32,0,32]},c),/starting ability/);
assert.equal(picker.makeBuild(megaRow,{ability:'Flash Fire',points:[2,0,0,32,0,32]},c).name,'Heatran-Mega');
assert.throws(()=>picker.rows(shared,{...evalResult,sourceDigest:'bad'}),/matching/);
(async()=>{
 const {webcrypto}=require('node:crypto');
 assert.equal((await picker.loadFiles(shared,evalResult,webcrypto)).length,loaded.length);
 await assert.rejects(()=>picker.loadFiles({...shared,retrievedAt:'tampered'},evalResult,webcrypto),/checksum/);
 console.log('Competitive build picker QA passed: matched snapshot, source preservation, unknown fields, explicit estimates and digest.');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Publication tests use synthetic sheets and an in-memory hypothetical policy;
// the denied and hypothetical-enabled policies exercise both paths.
(async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {gate,prepare,noRegression,promote,stage,stageSummary}=require('../scripts/publish-evidence.cjs');
 const configured=require('../config/competitive-publication.json');
 const policy={...configured,publicDelivery:false,permission:{confirmed:false,commercialUseConfirmed:false,evidence:null,reviewedAt:null}};
 const publishTime=Date.parse('2026-12-07T06:00:00Z');
 const enabled={...policy,publicDelivery:true,permission:{confirmed:true,commercialUseConfirmed:true,evidence:'Synthetic permission fixture only',reviewedAt:'2026-12-06T12:00:00Z'}};
 if(configured.publicDelivery===false)assert.equal(gate(configured,publishTime),false);
 assert.equal(gate(policy,publishTime),false);
 assert.equal(gate(enabled,publishTime),true);
 assert.equal(gate({...enabled,permission:{...enabled.permission,commercialUseConfirmed:false}},publishTime),false);
 assert.equal(gate({...enabled,permission:{...enabled.permission,evidence:''}},publishTime),false);
 assert.equal(gate(enabled,Date.parse('2026-12-06T22:59:59Z')),false);
 assert.equal(gate(enabled,Date.parse('2027-01-06T02:00:00Z')),false);
 const additions=[
  {...d,id:'6b101d30ada8eea1c94d7699',name:'🏆 METAVGC ARENA #6 | REG M-D | $10 🏆'},
  {...d,id:'6b0a89e0e0b5cca158bbf696',name:'Friday Fight Night 84! $50 Prize & Team Report M-D'},
  {...d,id:'6aff0e979c256f7bbd23ff05',name:'🍋Sitrus-Series🍋|Champions-MD|#85'},
  {...d,id:'6ad7442e8a8383117e3efee1',name:'London Corviknights VGC Weekly Tour 24! (Reg M-D)'}
 ];
 for(const event of additions){assert.equal(eventMetadata(event,now).final,true);assert.throws(()=>eventMetadata({...event,name:'Wrong event'},now),/title mismatch/);}
 assert.throws(()=>eventMetadata({...d,id:'6b0ae445ada8eea1c94d4ca6',name:'VGC Indigo League #9 (Prize: Shiny Heatran)'},now),/Unconfirmed/);
 const events=[covert,crown,{...d,id:'6ad8f1978a8383117e3f0c28',name:'Alpensee Tour (Reg M-D) #86'},...additions].map(e=>normalizeStandings(eventMetadata({...e,players:1},now),[rows[1]],c));
 const s=share({...source,events}),v=evaluate(s,c,pass);
 const feed=await prepare(s,v,c,publishTime);
 assert.equal(feed.builds.length,42);
 assert.equal(feed.events.length,7);
 assert.equal(feed.sourceDigest,s.contentDigest);
 assert.equal(feed.builds[0].points,null);
 assert.equal(feed.ladder,undefined);
 assert.ok(!JSON.stringify(feed).includes('fixture-'));
 assert.equal((await picker.loadFeed(feed,c,publishTime)).length,42);
 await assert.rejects(()=>picker.loadFeed({...feed,retrievedAt:'2026-12-04T00:00:00Z'},c,publishTime),/checksum/);
 await assert.rejects(()=>picker.loadFeed(feed,c,Date.parse('2027-01-06T02:00:00Z')),/season/);
 const missing=share({...source,events:events.slice(1)});
 await assert.rejects(()=>prepare(missing,evaluate(missing,c,pass),c,publishTime),/Incomplete reviewed event/);
 assert.throws(()=>noRegression(feed,{...feed,events:feed.events.slice(1)}),/loses validated coverage/);
 assert.throws(()=>noRegression(feed,{...feed,retrievedAt:'2026-12-03T00:00:00Z'}),/older/);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'metalab-feed-'));
 try{
  const cache=path.join(dir,'cache','feed.json'),target=path.join(dir,'site','competitive-feed.json');
  await assert.rejects(()=>promote(policy,s,v,cache,c,publishTime),/disabled/);
  assert.equal(fs.existsSync(cache),false);
  assert.equal((await stage(enabled,cache,target,c,publishTime)).status,'unavailable');
  await promote(enabled,s,v,cache,c,publishTime);
  assert.equal((await stage(enabled,cache,target,c,publishTime)).status,'available');
  const summaryPath=path.join(dir,'site','tournament-summary.json');
  assert.equal((await stageSummary(enabled,target,summaryPath,c,publishTime)).events,7);
  const api=require('../site/tournament-summary.js');
  const summary=JSON.parse(fs.readFileSync(summaryPath,'utf8'));
  const validated=await api.load(summary,publishTime);
  assert.equal(validated.events.length,7);
  assert.equal(validated.events[0].acceptedTeams,1);
  assert.equal(validated.events[0].usage[0].count,1);
  assert.equal(validated.sourceDigest,feed.contentDigest);
  await assert.rejects(()=>api.load({...summary,sourceDigest:'f'.repeat(64)},publishTime),/checksum/);
  assert.equal((await stageSummary(policy,target,summaryPath,c,publishTime)).status,'disabled');
  assert.equal(fs.existsSync(summaryPath),false);
  const before=fs.readFileSync(cache,'utf8');
  await assert.rejects(()=>promote(enabled,missing,evaluate(missing,c,pass),cache,c,publishTime),/Incomplete reviewed event/);
  assert.equal(fs.readFileSync(cache,'utf8'),before);
  await stage(enabled,cache,target,c,publishTime);
  assert.equal(fs.readFileSync(target,'utf8'),before);
  assert.equal((await stage(policy,cache,target,c,publishTime)).status,'disabled');
  assert.equal(fs.existsSync(target),false);
  fs.writeFileSync(cache,'invalid');
  await assert.rejects(()=>stage(enabled,cache,target,c,publishTime));
  assert.equal(fs.existsSync(target),false);
  await promote(enabled,s,v,cache,c,publishTime);
  assert.equal((await stage(enabled,cache,target,c,publishTime)).status,'available');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 console.log('Competitive delivery QA passed: default deny, season guard, full event coverage, minimized feed, atomic promotion and last-known-good fallback.');
})().catch(e=>{console.error(e);process.exitCode=1;});

(async()=>{
 const {track}=require('../scripts/track-evidence.cjs');
 const pair={shared,validation:evalResult};
 const r=await track([pair,pair]);
 assert.equal(r.events.length,1);assert.equal(r.allAccepted.acceptedTeams,23);
 assert.equal(r.reviewedTop20.acceptedTeams,18);
 const rilla=r.allAccepted.species.find(s=>s.name==='Rillaboom');
 assert.equal(rilla.usagePercent,100);assert.equal(rilla.items[0].value,'Assault Vest');
 assert.equal(rilla.items[0].denominator,23);
 assert.equal(rilla.statPointCoverage.known,0);assert.deepEqual(rilla.statPoints,[]);
 assert.equal(rilla.jointSets[0].set.statPoints,null);
 assert.equal(rilla.jointSets[0].set.moves.length,4);
 const latest=share({...source,retrievedAt:'2026-12-05T13:00:00Z'});
 const changed=await track([pair,{shared:latest,validation:evaluate(latest,c,pass)}]);
 assert.equal(changed.allAccepted.acceptedTeams,23);
 assert.equal(changed.events[0].retrievedAt,latest.retrievedAt);
 const {featured}=require('../site/tournament-spotlight.js');
 assert.equal(featured().latest.id,'6b101d30ada8eea1c94d7699');
 assert.equal(featured().largest.players,176);
 console.log('Tournament tracking QA passed: event deduplication, separate reference pool, per-field denominators and unknown SP.');
})().catch(e=>{console.error(e);process.exitCode=1;});


(async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {archive,pairs,inspect}=require('../scripts/archive-evidence.cjs');
 const {normalize,reconcile}=require('../scripts/import-pokebase-evidence.cjs');
 const permission={schemaVersion:1,source:'Limitless',localStorageConfirmed:true,researchUseConfirmed:true,permissionReference:'Synthetic fixture only'};
 permission.additionalSources=[{...permission,source:'MetaRoll'}];
 const pokebase={...permission,source:'PokéBase'};
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'metalab-history-'));
 try{
  await assert.rejects(()=>archive(root,shared,evalResult,{...permission,localStorageConfirmed:false}),/permission/);
  await assert.rejects(()=>archive(root,shared,evalResult,{...permission,additionalSources:[]}),/MetaRoll/);
  const one=await archive(root,shared,evalResult,permission);
  assert.equal(one.added,true);
  assert.equal((await archive(root,shared,evalResult,permission)).added,false);
  const latest=share({...source,retrievedAt:'2026-12-05T13:00:00Z'});
  const two=await archive(root,latest,evaluate(latest,c,pass),permission);
  assert.notEqual(one.key,two.key);
  assert.equal((await inspect(root)).events[0].versions.length,2);
  const list=await pairs(root);
  assert.equal(list.length,2);
  const report=await require('../scripts/track-evidence.cjs').track(list);
  assert.equal(report.allAccepted.acceptedTeams,23);
  const member=shared.events[0].teams[2].members[0];
  const target={eventId:shared.events[0].id,sourceDigest:shared.contentDigest,row:shared.events[0].teams[2].row,member:1,matchEvidence:'Synthetic exact source reference'};
  const record={recordId:'fixture-pokebase-1',sourceURL:'https://pokebase.app/pokemon-champions/teams/example',observationType:'tournament-member',species:member.species,item:member.item,ability:member.ability,nature:member.nature,moves:member.moves,statPointUnit:'champions-sp',spreadStatus:'published',statPoints:[2,32,0,0,0,32],target};
  const exportFile={kind:'metalab-pokebase-export',schemaVersion:1,source:'PokéBase',regulation:'M-D',format:'Doubles',retrievedAt:shared.retrievedAt,records:[record]};
  assert.throws(()=>normalize(exportFile,permission,c),/permission/);
  assert.throws(()=>normalize({...exportFile,records:[{...record,statPointUnit:'ev'}]},pokebase,c),/Champions SP/);
  assert.throws(()=>normalize({...exportFile,records:[{...record,spreadStatus:'estimated'}]},pokebase,c),/spread status/);
  assert.throws(()=>normalize({...exportFile,records:[record,{...record,recordId:'duplicate'}]},pokebase,c),/Duplicate tournament member/);
  const normalized=normalize(exportFile,pokebase,c);
  const [match]=await reconcile(normalized,list);
  assert.equal(match.status,'exact-set-match-review-required');
  assert.deepEqual(match.proposedStatPoints,[2,32,0,0,0,32]);
  assert.equal(member.statPoints,null);
  const [conflict]=await reconcile(normalize({...exportFile,records:[{...record,nature:'Jolly'}]},pokebase,c),list);
  assert.equal(conflict.status,'set-conflict');
  const [independent]=await reconcile(normalize({...exportFile,records:[{...record,observationType:'published-build',target:null}]},pokebase,c),list);
  assert.equal(independent.status,'independent-build-candidate');
  fs.appendFileSync(one.file,' ');
  // Whitespace alone is not data corruption; tamper with a field instead.
  const corrupt=JSON.parse(fs.readFileSync(one.file,'utf8'));
  corrupt.shared.retrievedAt='tampered';fs.writeFileSync(one.file,JSON.stringify(corrupt));
  await assert.rejects(()=>pairs(root),/checksum/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
 console.log('History and PokéBase import QA passed: permissions, immutable versions, deduplication, explicit SP, exact-match proposals and corruption detection.');
})().catch(e=>{console.error(e);process.exitCode=1;});
