/* MetaLab Champions mechanics adapter. One calculation path for all callers.
 * The catalogue and Smogon generation are supplied explicitly. No DOM, storage,
 * team state, or UI dependencies; inputs are not mutated by damage().
 */
(function(root,factory){
 'use strict';
 const api={create:factory};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MetaLabMechanics=api;
})(typeof globalThis!=='undefined'?globalThis:this,function createMechanics(dependencies){
 'use strict';
 const {getCalc,id,exactForm,formsFor,baseStats,parseSP,validSP,natureName,megaAbilities,canonicalItem,availableItems,itemForms,displayName,calculatedStats,MOVE_FIELDS,moveInfo,learnableMoves}=dependencies;
 const statIDs=['hp','atk','def','spa','spd','spe'];
 const objectStats=arr=>Object.fromEntries(statIDs.map((k,i)=>[k,arr[i]]));
 let gen=null;
const aliases={'Floette-Eternal':'Floette-Eternal','Meowstic-F':'Meowstic-F','Meowstic-Mega-F':'Meowstic-Mega','Tatsugiri-Mega-Droopy':'Tatsugiri-Mega','Tatsugiri-Mega-Stretchy':'Tatsugiri-Mega','Sinistcha-Masterpiece':'Sinistcha','Polteageist-Antique':'Polteageist','Maushold-Four':'Maushold-Four','Gourgeist-Super':'Gourgeist-Super','Greninja-Battle-Bond':'Greninja-Bond'};
function engine(){
 if(gen)return gen;
 const c=getCalc();
 if(!c?.Generations||!c?.Pokemon||!c?.Move||!c?.calculate)throw Error('Damage engine not loaded. Refresh after deployment.');
 const g=c.Generations.get(0);
 if(g.num!==0)throw Error('Champions mechanics unavailable.');
 const p=new c.Pokemon(g,'Sneasler',{level:50,nature:'Jolly',evs:{atk:32,spe:32,hp:2},ability:'Unburden'});
 if(p.rawStats.atk!==182||p.rawStats.spe!==189||p.rawStats.hp!==157)throw Error('Champions Stat Point smoke test failed.');
 gen=g;return g;
}
function engineSpecies(name){
 const g=engine(),f=exactForm(name);if(!f)throw Error('Unknown form: '+name);
 const direct=[f.name,aliases[f.name],f.name.replace(/-Mega-([XYZ])$/,'-Mega-$1')].filter(Boolean);if(['Tatsugiri-Droopy','Tatsugiri-Stretchy'].includes(f.name))direct.push('Tatsugiri');
 if(f.cosmetic||f.name.startsWith('Alcremie-')||/^Squawkabilly-/.test(f.name))direct.push(formsFor(f.name)[0].name);
 for(const n of direct){const s=g.species.get(id(n));if(s?.baseStats)return s;}
 throw Error('Engine species data unavailable for '+displayName(name));
}
function makePokemon(p){
 const c=getCalc(),g=engine(),s=engineSpecies(p.name),base=baseStats(p.name),form=exactForm(p.name);
 const sp=parseSP(p.sp||'');if(!base||!validSP(sp))throw Error('Use a valid 0–32 per stat, 66-point spread for '+displayName(p.name));
 if(p.nature&&!natureName(p.nature))throw Error('Invalid nature.');
 const ability=form.stone?megaAbilities(p.name)[0]:p.ability;
 const item=p.item?canonicalItem(p.item):'';
 if(p.item&&!item)throw Error('Unknown held item: '+p.item);
 if(item&&!g.items.get(id(item)))throw Error('This engine does not support '+item+' yet.');
 if(item&&!availableItems(p.name).some(x=>id(x)===id(item)))throw Error('Review held item for '+displayName(p.name));
 if(form.stone&&id(item)!==id(form.stone))throw Error('Select the matching Mega Stone.');
 if(!form.stone&&itemForms(p.name).some(f=>id(f.stone)===id(item)))throw Error('Select the Mega form or remove the Mega Stone.');
 const hp=Math.max(1,Math.floor(calculatedStats(p.name,sp,p.nature||'')[0]*Math.max(1,Math.min(100,Number(p.hp)||100))/100));
 const opt={level:50,nature:natureName(p.nature)||'Hardy',evs:objectStats(sp),ability:ability||'No Ability',abilityOn:!!p.abilityOn,item:item||undefined,curHP:hp,status:p.status||'',boosts:objectStats([0,...(p.stages||[0,0,0,0,0])]),moves:MOVE_FIELDS.map(k=>p[k]).filter(Boolean),overrides:{baseStats:objectStats(base),types:form.types.slice(),weightkg:s.weightkg}};
 const pokemon=new c.Pokemon(g,s.name,opt),expected=calculatedStats(p.name,sp,p.nature||'');
 if(statIDs.some((k,i)=>pokemon.rawStats[k]!==expected[i]))throw Error('Engine stat mismatch for '+displayName(p.name)+'.');
 if((pokemon.item||'')!==item||pokemon.nature!==opt.nature)throw Error('Engine did not retain the selected item or nature.');
 return pokemon;
}
function makeField(b,reverse=false){
 const aSide={isHelpingHand:!!b.help,isTailwind:!!b.tailA},dSide={isReflect:!!b.reflect,isLightScreen:!!b.screen,isAuroraVeil:!!b.veil,isFriendGuard:!!b.friend,isTailwind:!!b.tailB};
 const c=getCalc();return new c.Field({gameType:b.format,weather:b.weather||undefined,terrain:b.terrain||undefined,isGravity:!!b.gravity,attackerSide:reverse?dSide:aSide,defenderSide:reverse?aSide:dSide});
}
function rollsOf(d){
 if(typeof d==='number')return [d];
 if(Array.isArray(d)&&d.length===16&&d.every(Number.isFinite))return d;
 return null;
}
function damage(a,d,move,b,reverse=false){
 try{
  const c=getCalc(),g=engine(),m=moveInfo(move);
  if(!m||m.category==='status')throw Error('Select a damaging move.');
  if(!legalCalcMoves(a,true).includes(m.name))throw Error('Move not available to the selected starting form.');
  if(!g.moves.get(id(m.name)))throw Error('Move not supported by this engine.');
  const at=makePokemon(a),df=makePokemon(d);
  const inputs={attacker:{name:displayName(a.name),item:at.item||'None',nature:at.nature,stats:{...at.rawStats},ability:at.ability},defender:{name:displayName(d.name),item:df.item||'None',nature:df.nature,stats:{...df.rawStats},ability:df.ability},format:b.format,spread:!!m.spread&&!b.singleTarget&&b.format==='Doubles'};
  const target=m.spread&&b.singleTarget?'normal':m.target;
  const overrides={type:m.type,category:m.category[0].toUpperCase()+m.category.slice(1),priority:m.priority};
  if(m.power>0)overrides.basePower=m.power;
  if(target)overrides.target=target;
  const attack=new c.Move(g,m.name,{ability:at.ability,item:at.item,isCrit:!!b.crit,overrides});
  const result=c.calculate(g,at,df,attack,makeField(b,reverse));
  const [min,max]=result.range();
  if(!Number.isFinite(min)||!Number.isFinite(max)||min<0||max<min)throw Error('Engine returned no usable damage.');
  const hp=result.defender.curHP(),full=result.defender.maxHP(),rolls=rollsOf(result.damage);
  const ko=rolls?rolls.filter(x=>x>=hp).length/rolls.length:null;
  let two=null;if(rolls){let wins=0;for(const x of rolls)for(const y of rolls)if(x+y>=hp)wins++;two=wins/(rolls.length**2);}
  return {ok:true,inputs,move:m.name,min,max,hp,full,rolls,ko,two,speedA:result.attacker.stats.spe,speedD:result.defender.stats.spe,accuracy:m.accuracy,summary:displayName(a.name)+' '+m.name+' → '+displayName(d.name)+': '+min+'–'+max+' HP ('+pct(min,full)+'–'+pct(max,full)+' max HP)'};
 }catch(e){return {ok:false,error:e.message};}
}
const pct=(x,h)=>h?((x/h)*100).toFixed(1)+'%':'—';
const odds=n=>n==null?'Not available':(100*n).toFixed(1)+'%';
// The same starting-form learnset is used by all calculator selectors.
function legalCalcMoves(p,damaging=false){
 if(!p?.name)return [];
 return learnableMoves(p.name).filter(n=>{const m=moveInfo(n);return !!m&&(!damaging||m.category!=='status')&&!(p.item==='Assault Vest'&&m.category==='status');});
}
function sanitizeCalcMoves(p){
 const legal=new Set(legalCalcMoves(p)),used=new Set();
 for(const k of MOVE_FIELDS){const m=moveInfo(p[k]);if(!m||!legal.has(m.name)||used.has(m.name))p[k]='';else {p[k]=m.name;used.add(m.name);}}
 return p;
}

 return Object.freeze({engine,damage,makePokemon,legalCalcMoves,sanitizeCalcMoves,pct,odds});
});
