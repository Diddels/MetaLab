'use strict';
// A separate cross-check; never changes the underlying observation or its reference flag.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {loadCatalogue}=require('./evidence-catalogue.cjs');
const PIN='091a4629d4c1cbb4948b1082bf451ed25b0eca18';
const ENGINE='7aa073fb2e466ad984fa24619312f87e42543a46';
const LIMIT=64;
const key=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function memberEvidence(m,c){
 const options=m.species?c.abilityOptions(m.species):[];
 const megaOptions=m.megaCandidate?c.megaAbilities(m.megaCandidate):[];
 const starting=options.find(a=>key(a)===key(m.ability))||null;
 const megaOnly=!starting&&!!m.ability&&megaOptions.some(a=>key(a)===key(m.ability));
 const issues=m.issues.filter(i=>!(megaOnly&&i==='unverified starting ability'));
 return {submittedAbility:m.ability,startingAbility:starting,
  startingAbilityStatus:starting?'published': 'unknown',
  megaAbility:megaOnly?megaOptions.find(a=>key(a)===key(m.ability)):megaOptions.length===1?megaOptions[0]:null,
  megaAbilityStatus:megaOnly?'submitted-post-mega':megaOptions.length===1?'catalogue-derived':'unknown',
  options:starting?[starting]:megaOnly?options: m.ability?[m.ability]:[],
  issues};
}
function crossCheck(team,c,validateTeam){
 const evidence=team.members.map(m=>memberEvidence(m,c));
 const substantive=team.issues.filter(i=>i!=='member validation needs review');
 const unresolved=evidence.some(m=>m.issues.length)||substantive.length>0;
 const known=team.members.length===6&&team.members.every((m,i)=>m.species&&m.item!==null&&m.nature&&m.moves.length===4&&evidence[i].options.length);
 const missing=team.members.some((m,i)=>m.statPoints===null||evidence[i].startingAbility===null);
 let checks=0,accepted=false,exhaustive=true,firstErrors=[];
 if(known){
  function visit(i,sets){
   if(accepted)return;
   if(checks>=LIMIT){exhaustive=false;return;}
   if(i===6){
    checks++;
    // Zero SP for unknown points is a legality witness only. It is never an observed or recommended spread.
    const errors=validateTeam(structuredClone(sets));
    if(!Array.isArray(errors))throw Error('Unexpected legality validator response');
    if(!errors.length)accepted=true;
    else if(!firstErrors.length)firstErrors=errors.map(String).map(s=>s.slice(0,240));
    return;
   }
   const m=team.members[i];
   for(const ability of evidence[i].options){
    visit(i+1,[...sets,{species:m.species,item:m.item,nature:m.nature,ability,moves:m.moves.slice(),level:50,evs:m.statPoints?{...m.statPoints}:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0}}]);
    if(accepted)return;
   }
  }
  visit(0,[]);
 }
 // Never turn an ambiguous sheet into an invalid claim just because a hypothetical completion failed.
 // Confirm duplicate-item rule conflict only when both validators agree on that same rule.
 const itemConflict=substantive.includes('duplicate held item')&&firstErrors.some(e=>/item clause|same item|duplicate item|more than one of the same item/i.test(e));
 const level=itemConflict?'rule-conflict':!unresolved&&accepted?(missing?'competitive-evidence':'battle-ready'):'requires-review';
 return {level,checks,legality:accepted?'legal-completion-found':!known?'not-testable':!exhaustive?'bounded-inconclusive':'no-legal-completion-found',
  missingStartingAbility:evidence.filter(m=>!m.startingAbility).length,missingStatPoints:team.members.filter(m=>m.statPoints===null).length,
  firstErrors,memberEvidence:evidence.map(({options,...m})=>m)};
}
function evaluate(snapshot,c,validateTeam){
 const {contentDigest,...body}=snapshot;
 if(body.kind!=='metalab-competitive-evidence'||body.schemaVersion!==1||body.regulation!=='M-D'||body.format!=='Doubles'||contentDigest!==digest(body))throw Error('Invalid shared evidence contract or digest');
 const totals={},top20={},transitions={},events=[];
 for(const e of body.events){
  const teams=e.teams.map(t=>{
   const result=crossCheck(t,c,validateTeam);
   const top=e.final&&Number.isInteger(t.placing)&&t.placing>=1&&t.placing<=20;
   const candidate=top&&['competitive-evidence','battle-ready'].includes(result.level);
   totals[result.level]=(totals[result.level]||0)+1;
   if(top)top20[result.level]=(top20[result.level]||0)+1;
   const k=t.validation+' -> '+result.level;transitions[k]=(transitions[k]||0)+1;
   return {row:t.row,placing:t.placing,originalReference:t.reference,referenceCandidate:candidate,...result};
  });
  events.push({id:e.id,teams});
 }
 return {schemaVersion:1,kind:'metalab-evidence-validation',sourceDigest:contentDigest,researchCommit:PIN,engineRevision:ENGINE,
  limitations:['Legality witness only; not proof of actual hidden ability or SP','Original reference flags unchanged','Rule conflict describes submitted sheet, not player conduct','No in-game validation or foreign-language translations'],totals,top20,transitions,events};
}
if(require.main===module){
 const [file,research]=process.argv.slice(2);
 if(!file||!research)throw Error('Usage: node scripts/validate-evidence.cjs SHARED.json RESEARCH_CHECKOUT');
 const {execFileSync}=require('node:child_process');
 const root=path.resolve(research);
 const revision=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
 if(revision!==PIN||execFileSync('git',['-C',root,'status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim())throw Error('Research checkout mismatch');
 const engine=require(path.join(root,'intelligence','engine.cjs'));
 const pins=require(path.join(root,'intelligence','pins.json'));
 if(pins.showdown.revision!==ENGINE)throw Error('Unexpected simulator pin');
 const snapshot=JSON.parse(fs.readFileSync(file,'utf8'));
 const report=evaluate(snapshot,loadCatalogue(),engine.validateTeam);
 fs.writeFileSync(file.replace(/-shared\.json$/,'-validation.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log('Independent legality comparison',JSON.stringify({totals:report.totals,top20:report.top20,transitions:report.transitions}));
}
module.exports={memberEvidence,crossCheck,evaluate};
