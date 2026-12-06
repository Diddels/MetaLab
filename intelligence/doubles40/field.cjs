'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { verifiedRoot } = require('../dependencies.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'),'dist/sim'));
const { validateTeam } = require('../engine.cjs');
const { pool: original } = require('../top20/pool.cjs');
const { teams: smokeTeams } = require('../teams.cjs');
const { signature } = require('../team-space.cjs');
const { digest } = require('../seeds.cjs');
const { ninetalesMoves } = require('./ninetales.cjs');
const dex = Dex.mod('champions');
const events = [
  ['6ad8f1978a8383117e3f0c28','Alpensee 86','training'],
  ['6aff0e979c256f7bbd23ff05','Sitrus 85','training'],
  ['6ad7442e8a8383117e3efee1','London Corviknights 24','evaluation'],
  ['6b0ae445ada8eea1c94d4ca6','Indigo League 9','evaluation'],
];
const dir = path.join(__dirname,'../local-data/doubles40');
const expected = [
  'a980af215614104adc38d7b5a63f5cdbdd1dbfc3107a63ae77b126365988439b',
  '366b937fa8047f1aa262569c2d6571a6e08061e3f1e929f5cf852a8d160b31ee',
  'd4d530cff71fc916b77807727bec0d334acb0bb87d24503fcc7bf4b0a1482172',
  '7a4cd5475672231c918567da7d322d191164506bcbb42b860761b2fbbf64b9a5',
];
const aliases = { 'Eternal Flower Floette':'Floette-Eternal','Indeedee ♀':'Indeedee-F','Basculegion ♀':'Basculegion-F',
  'Tatsugiri Droopy Form':'Tatsugiri-Droopy','Tatsugiri Stretchy Form':'Tatsugiri-Stretchy',
  'Heat Rotom':'Rotom-Heat','Wash Rotom':'Rotom-Wash','Mow Rotom':'Rotom-Mow' };
function base(name) {
  const match = /^(Hisuian|Alolan|Galarian) (.+)$/.exec(name);
  if(match) return match[2]+'-'+({Hisuian:'Hisui',Alolan:'Alola',Galarian:'Galar'})[match[1]];
  return aliases[name] || name;
}
function attackStat(set) {
  const moves = set.moves.map(m=>dex.moves.get(m));
  const physical = moves.filter(m=>m.category==='Physical').length, special=moves.filter(m=>m.category==='Special').length;
  return physical===special ? (dex.species.get(set.species).baseStats.atk>dex.species.get(set.species).baseStats.spa?'atk':'spa') :
    (physical>special?'atk':'spa');
}
function modelSet(entry,model) {
  const species=dex.species.get(base(entry.name)), nature=dex.natures.get(entry.nature || '');
  if(!species.exists || !nature.exists || !entry.ability || !Array.isArray(entry.attacks) || entry.attacks.length!==4) return null;
  const set={species:species.name,ability:entry.ability.trim(),item:(entry.item || '').trim(),nature:nature.name,moves:entry.attacks.map(m=>m.trim()),level:50};
  const atk=set.moves.includes('Body Press') && set.moves.includes('Iron Defense') ? 'def' : attackStat(set);
  set.evs=model==='bulk' ? {hp:32,[atk]:32,spd:2} : {hp:2,[atk]:32,spe:32};
  return set;
}
// Store only public set facts and placing locally. Anonymous API response order breaks ties.
async function collect() {
  fs.mkdirSync(dir,{recursive:true});
  for(const [index,[id]] of events.entries()) {
    const file=path.join(dir,id+'.json');
    if(fs.existsSync(file)) continue;
    const url='https://play.limitlesstcg.com/api/tournaments/'+id+'/standings';
    const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
    if(!response.ok) throw Error(url+' HTTP '+response.status);
    const rows=await response.json();
    const clean=rows.filter(r=>Array.isArray(r.decklist) && r.decklist.length===6).map(r=>({
      placing:r.placing, sets:r.decklist.map(({name,ability,item,nature,attacks})=>({name,ability,item,nature,attacks})) }));
    const snapshot=JSON.stringify(clean);
    if(digest(snapshot)!==expected[index]) throw Error('Tournament snapshot changed: '+id+' '+digest(snapshot));
    const temp=file+'.'+process.pid+'.tmp';
    fs.writeFileSync(temp,snapshot);
    fs.renameSync(temp,file);
  }
}
function profileLegal(set) {
  const filler=Object.values(smokeTeams()).flat().filter(p=>dex.species.get(p.species).baseSpecies!==dex.species.get(set.species).baseSpecies);
  const rest=filler.slice(0,5).map(p=>({...p,item:''}));
  return !validateTeam([set,...rest]).length;
}
// Preserve the ability, attacking category and complete moveset actually seen with each item.
function pairObservedItems(profile, samples, allItems = false) {
  const items = [], movesByItem = {};
  for (const item of profile.items) {
    if (!allItems && !dex.items.get(item).isChoice) {
      items.push(item);
      continue;
    }
    const set = samples.find(s => s.species === profile.species && s.ability === profile.ability &&
      s.item === item && attackStat(s) === profile.attack && profileLegal(s));
    if (set) {
      items.push(item);
      movesByItem[item] = [...set.moves];
    }
  }
  return {...profile, items, movesByItem};
}
function buildField({legacyItems = false} = {}) {
  const counts=new Map(), samples=new Map(), training=[], evaluation=[], metadata=[], skipped=[];
  const trainCompositions=new Set(), evalCompositions=new Set();
  for(const [id,title,phase] of events) {
    const raw=fs.readFileSync(path.join(dir,id+'.json'),'utf8'), rows=JSON.parse(raw);
    if(digest(raw)!==expected[metadata.length]) throw Error('Tournament snapshot changed: '+id+' '+digest(raw));
    metadata.push({id,title,phase,source:'https://play.limitlesstcg.com/tournament/'+id+'/details',
      digest:digest(raw), sheets:rows.length});
    let selected=0;
    for(const [idx,row] of rows.entries()) {
      if(phase==='training') for(const entry of row.sets) {
        const mon=dex.species.get(base(entry.name));
        if(!mon.exists) continue;
        counts.set(mon.baseSpecies,(counts.get(mon.baseSpecies)||0)+1);
        const s=modelSet(entry,'fast');
        if(s) { if(!samples.has(mon.baseSpecies)) samples.set(mon.baseSpecies,[]); samples.get(mon.baseSpecies).push(s); }
      }
      if(selected>=6) continue;
      const fast=row.sets.map(p=>modelSet(p,'fast'));
      if(fast.some(x=>!x)) { skipped.push({id,row:idx+1,reason:'incomplete set or unresolved form'}); continue; }
      const errors=validateTeam(fast), sig=signature(fast);
      if(errors.length || trainCompositions.has(sig) || evalCompositions.has(sig)) {
        skipped.push({id,row:idx+1,reason:errors.join(' / ') || 'duplicate composition'});continue;
      }
      const team={event:title,row:idx+1,placing:row.placing,fast,bulk:row.sets.map(p=>modelSet(p,'bulk'))};
      if(phase==='training') { training.push(team); trainCompositions.add(sig); }
      else { evaluation.push(team); evalCompositions.add(sig); }
      selected++;
    }
    if(selected!==6) throw Error('Too few eligible sheets for '+title);
  }
  const profiles=structuredClone(original).map(p=>legacyItems ? p :
    pairObservedItems(p,samples.get(dex.species.get(p.species).baseSpecies) || []));
  const families=new Set(profiles.map(p=>dex.species.get(p.species).baseSpecies));
  profiles.find(p=>p.species==='Kingambit').items.push('Chople Berry');
  const additions=[];
  for(const [family,count] of [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'en'))) {
    if(families.size===40) break;
    if(families.has(family)) continue;
    const sets=samples.get(family)||[], chosen=sets.find(profileLegal);
    if(!chosen) continue;
    const observed=[...new Set(sets.filter(s=>s.species===chosen.species).map(s=>s.item))].filter(Boolean);
    const items=legacyItems ? observed.filter(item=>profileLegal({...chosen,item})).slice(0,4) : observed;
    let profile={species:chosen.species,ability:chosen.ability,attack:attackStat(chosen),moves:chosen.moves,items};
    if(!legacyItems) {
      profile=pairObservedItems(profile,sets,true);
      if(chosen.species==='Ninetales-Alola' && chosen.ability==='Snow Warning') {
        for(const [item,moves] of Object.entries(ninetalesMoves)) {
          if(!profileLegal({...chosen,item,moves})) throw Error('Unsupported Ninetales role: '+item);
        }
        profile.items=[...new Set([...Object.keys(ninetalesMoves),...profile.items])];
        Object.assign(profile.movesByItem,structuredClone(ninetalesMoves));
      }
      profile.items=profile.items.slice(0,4);
      profile.movesByItem=Object.fromEntries(profile.items.map(item=>[item,profile.movesByItem[item]]));
    }
    if(!profile.items.length) continue;
    profiles.push(profile);
    additions.push({species:chosen.species,count}); families.add(family);
  }
  if(families.size!==40) throw Error('Expected 40 distinct species families');
  return { profiles, additions, training, evaluation, metadata, skipped };
}
function confirmationField(excluded) {
  const used=new Set(excluded), accepted=[], skipped=[];
  for(const [id,event,phase] of events) {
    if(phase!=='evaluation') continue;
    const raw=fs.readFileSync(path.join(dir,id+'.json'),'utf8');
    if(digest(raw)!==expected[events.findIndex(e=>e[0]===id)]) throw Error('Tournament snapshot changed: '+id);
    for (const [i,row] of JSON.parse(raw).entries()) {
      const fast=row.sets.map(p=>modelSet(p,'fast'));
      if(fast.some(x=>!x)) {skipped.push({event,row:i+1,reason:'incomplete set'});continue;}
      const key=signature(fast);
      if(used.has(key)) {skipped.push({event,row:i+1,reason:'previous composition'});continue;}
      const bulk=row.sets.map(p=>modelSet(p,'bulk'));
      const errors=[...validateTeam(fast),...validateTeam(bulk)];
      if(errors.length) {skipped.push({event,row:i+1,reason:errors.join(' / ')});continue;}
      accepted.push({event,row:i+1,fast,bulk});
      used.add(key);
    }
  }
  return {accepted,skipped};
}
if(require.main===module) collect().then(()=>console.log(buildField().additions)).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={events,collect,buildField,confirmationField,pairObservedItems};
