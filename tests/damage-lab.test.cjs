/* Regression tests for the actual Damage Lab adapter and pinned Champions engine.
 * Level 50, two-target doubles, full HP, no other modifiers.
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('site/index.html'),js=html.match(/<script>([\s\S]*?)<\/script>/)[1],seed=js.match(/const SEED=(\[[^\n]*\]);/)[1];
function slice(a,b){const x=js.indexOf(a),y=js.indexOf(b,x+1);assert.ok(x>=0&&y>x);return js.slice(x,y);}
const pure=slice('const TYPE_CHART=','const MEGA_ROSTER')+slice('const MEGA_ROSTER','function renderFormControl')+slice('function parseSP','function renderRoleSpreads')+slice('const BASE_STATS=','function renderNatureControl')+slice('const MOVE_NAMES=','const BUILD_STEPS=');
const ctx=vm.createContext({console,localStorage:{getItem:()=>null,setItem(){}},document:{querySelectorAll:()=>[]}});ctx.window=ctx;
for(const file of ['calc-data.js','calc-engine.js'])vm.runInContext(read('site/vendor/'+file),ctx,{filename:file});
vm.runInContext("const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');const SEED="+seed+";const state={format:'Doubles'};const $=()=>null;const blank=()=>({name:'',sp:'',role:'',item:'',ability:'',nature:'',move1:'',move2:'',move3:'',move4:''});"+pure,ctx);
// The same production adapter is loaded by the UI and by an independent
// Node caller. The latter requires no document or localStorage.
vm.runInContext(read('site/mechanics.js'),ctx,{filename:'mechanics.js'});
const catalogue=vm.runInContext('({id,exactForm,formsFor,baseStats,parseSP,validSP,natureName,megaAbilities,canonicalItem,availableItems,itemForms,displayName,calculatedStats,MOVE_FIELDS,moveInfo,learnableMoves})',ctx);
const headless=require('../site/mechanics.js').create({...catalogue,getCalc:()=>ctx.calc});
const lab=read('site/damage-lab.js');
const anchor='window.renderDamageLab=renderDamageLab;window.renderCoachTips=renderCoachTips;';
assert.ok(lab.includes(anchor));
vm.runInContext(lab.replace(anchor,"window.testLab={damage,makePokemon,changeHeldItem,updateOutput,calculateNow,fresh,legalCalcMoves,sanitizeCalcMoves,bestMoves,chosenMove,searchBenchmark,redistribute,benchmarkPass,setLab:x=>lab=x,getLab:()=>lab};"),ctx);
const t=ctx.testLab;
const a={name:'Aerodactyl',ability:'Pressure',item:'',nature:'Jolly',sp:'2 / 32 / 0 / 0 / 0 / 32',hp:100,move1:'Rock Slide'};
const d={name:'Clefable-Mega',ability:'Magic Guard',item:'Clefablite',nature:'Modest',sp:'32 / 0 / 0 / 32 / 0 / 2',hp:100};
const b={format:'Doubles',weather:'',terrain:'',singleTarget:false};
const run=(attacker=a,defender=d,field=b)=>{
 const r=t.damage(attacker,defender,'Rock Slide',field);
 assert.ok(r.ok,r.error);return r;
};
const base=run();
assert.equal(base.inputs.attacker.stats.atk,157);
assert.equal(base.inputs.defender.stats.def,113);
assert.equal(base.full,202);
assert.equal(base.inputs.defender.ability,'Magic Bounce');
assert.equal(base.inputs.spread,true);
assert.deepEqual([base.min,base.max],[86,104]);
const variants={};
for(const item of ['Hard Stone','Life Orb','Choice Band','Focus Sash']){
 const p={...a};
 assert.ok(t.changeHeldItem(p,item));
 const r=run(p);
 assert.equal(r.inputs.attacker.item,item);
 if(item==='Focus Sash')assert.deepEqual([r.min,r.max],[base.min,base.max]);
 else assert.ok(r.min>base.min&&r.max>base.max,item+' must increase damage');
 variants[item]=[r.min,r.max];
}
const adamant=run({...a,nature:'Adamant'});
assert.equal(adamant.inputs.attacker.stats.atk,172);
assert.ok(adamant.min>base.min&&adamant.max>base.max);
const bold=run(a,{...d,nature:'Bold'});
assert.equal(bold.inputs.defender.stats.def,124);
assert.ok(bold.max<base.max);
assert.ok(run(a,d,{...b,singleTarget:true}).max>base.max);
const p={...a,item:'Life Orb'};
assert.ok(t.changeHeldItem(p,''));assert.deepEqual([run(p).min,run(p).max],[base.min,base.max]);
assert.deepEqual([run().min,run().max],[base.min,base.max],'Previous calculations must not mutate engine inputs');
// Actual adapter rejects impossible moves; selectors use the same list.
assert.ok(t.legalCalcMoves(a,true).includes('Rock Slide'));
assert.ok(!t.legalCalcMoves(a,true).includes('Spore'));
assert.ok(!t.legalCalcMoves(a,true).includes('Protect'));
assert.ok(t.legalCalcMoves(a).includes('Protect'));
assert.ok(!t.legalCalcMoves({...a,item:'Assault Vest'}).includes('Protect'));
assert.ok(!t.damage(a,d,'Spore',b).ok);
assert.deepEqual(Array.from(t.legalCalcMoves({...a,name:'Aerodactyl-Mega'})),Array.from(t.legalCalcMoves(a)));
assert.notDeepEqual(Array.from(t.legalCalcMoves({name:'Raichu-Alola'})),Array.from(t.legalCalcMoves({name:'Raichu'})));
const dirty={...a,move2:'Rock Slide',move3:'Spore',move4:'Protect'};
t.sanitizeCalcMoves(dirty);assert.equal(dirty.move1,'Rock Slide');assert.equal(dirty.move2,'');assert.equal(dirty.move3,'');assert.equal(dirty.move4,'Protect');
assert.deepEqual(Array.from(t.bestMoves(dirty)),['Rock Slide']);
t.sanitizeCalcMoves({...dirty,item:'Assault Vest'});assert.equal(a.item,'','Do not change original team build');
// State regression: after Calculate, normal input updates retain live results;
// expensive optimizer/matrix changes invalidate results until Calculate is pressed again.
const session=t.fresh();Object.assign(session,{a:{...a},d:{...d},move:'Rock Slide'});
t.setLab(session);assert.equal(session.calculated,false);
t.calculateNow();assert.equal(session.calculated,true);
session.a.nature='Adamant';t.updateOutput();assert.equal(session.calculated,true);
session.a.item='Life Orb';t.updateOutput();assert.equal(session.calculated,true);
session.mode='optimize';t.updateOutput();assert.equal(session.calculated,false);
session.move='Spore';assert.equal(t.chosenMove(session.a,'move'),'');
console.log('Damage Lab regression passed:',JSON.stringify({baseline:[base.min,base.max],items:variants,adamant:[adamant.min,adamant.max],bold:[bold.min,bold.max]}));

// Preview 5: real engine regression for the reported matchup and optimizer goals.
const ghold={name:'Gholdengo',ability:'Good as Gold',item:'Life Orb',nature:'Modest',sp:'32 / 0 / 0 / 32 / 0 / 2',hp:100,move1:'Make It Rain'};
const floette={name:'Floette-Eternal',ability:'Flower Veil',item:'Choice Specs',nature:'Modest',sp:'2 / 0 / 0 / 32 / 0 / 32',hp:100,move1:'Light of Ruin'};
const original=JSON.stringify(floette);
const startDamage=t.damage(ghold,floette,'Make It Rain',b);
assert.ok(startDamage.ok,startDamage.error);
const opt=t.searchBenchmark('survive',ghold,floette,'Make It Rain',b);
assert.ok(!opt.error,opt.error);
assert.equal(opt.baseline.max,startDamage.max);
assert.equal(JSON.stringify(floette),original,'Optimizer must not modify original builds');
assert.equal(opt.q.item,floette.item);assert.equal(opt.q.nature,floette.nature);
const points=opt.q.sp.split(' / ').map(Number);
assert.ok(points.every(x=>Number.isInteger(x)&&x>=0&&x<=32));
assert.equal(points.reduce((a,b)=>a+b,0),66);
assert.ok((opt.r.hp-opt.r.max)/opt.r.hp >= (startDamage.hp-startDamage.max)/startDamage.hp);
const verified=t.damage(ghold,opt.q,'Make It Rain',b);
assert.ok(verified.ok,verified.error);
assert.deepEqual([verified.min,verified.max,verified.hp],[opt.r.min,opt.r.max,opt.r.hp]);
if(opt.status==='found'||opt.status==='already')assert.ok(verified.max<verified.hp);
if(startDamage.max>=startDamage.hp&&opt.status==='found')assert.ok(points[0]+points[4]>2,'Survival requires reallocating points from other stats');
assert.equal(JSON.stringify(opt),JSON.stringify(t.searchBenchmark('survive',ghold,floette,'Make It Rain',b)),'Search must be deterministic');
const already=t.searchBenchmark('survive',a,d,'Rock Slide',b);
assert.equal(already.status,'already');assert.equal(already.q.sp,d.sp);
const hard=t.searchBenchmark('survive',ghold,floette,'Make It Rain',{...b,singleTarget:true,help:true,crit:true});
assert.ok(!hard.error,hard.error);assert.ok(hard.baseline.ok&&hard.r.ok);
assert.ok(['found','partial','notfound','already'].includes(hard.status));
assert.ok((hard.r.hp-hard.r.max)/hard.r.hp >= (hard.baseline.hp-hard.baseline.max)/hard.baseline.hp);
const redistributed=Array.from(t.redistribute([2,0,0,32,0,32],[0,4],[20,14],floette));
assert.deepEqual(redistributed,[20,0,0,32,14,0]);
const speed=t.searchBenchmark('speed',a,d,'Rock Slide',b);
assert.ok(!speed.error,speed.error);assert.ok(t.benchmarkPass('speed',speed.r,b));
const slower=t.searchBenchmark('underspeed',a,d,'Rock Slide',b);
assert.ok(!slower.error,slower.error);if(slower.status==='found'||slower.status==='already')assert.ok(slower.r.speedA<slower.r.speedD);
assert.equal(t.benchmarkPass('speed',{speedA:100,speedD:100},b),false);
assert.equal(t.benchmarkPass('underspeed',{speedA:100,speedD:120},b),true);
assert.equal(t.benchmarkPass('speed',{speedA:100,speedD:120},{...b,trick:true}),true);
assert.ok(t.searchBenchmark('survive',ghold,{...floette,item:'invalid item'},'Make It Rain',b).error);
console.log('Optimizer regression passed:',JSON.stringify({floette:opt.status,current:[startDamage.min,startDamage.max],recommended:[opt.r.min,opt.r.max],spread:opt.q.sp,hard:hard.status}));

// P0 mechanics QA: reference outcomes previously observed in the pinned
// engine and directional checks for independent battle modifiers.
const independent=headless.damage(a,d,'Rock Slide',b);
assert.equal(independent.ok,true,independent.error);
assert.equal(JSON.stringify(independent),JSON.stringify(base),'UI and headless mechanics must agree');
assert.deepEqual([variants['Hard Stone'][0],variants['Hard Stone'][1]],[108,128]);
assert.deepEqual(variants['Life Orb'],[112,135]);
assert.deepEqual(variants['Choice Band'],[132,156]);
assert.deepEqual([adamant.min,adamant.max],[98,116]);
assert.deepEqual([bold.min,bold.max],[80,96]);
assert.deepEqual([startDamage.min,startDamage.max],[179,213]);
assert.deepEqual([opt.r.min,opt.r.max],[151,179]);
const check=(attacker,defender,move,field=b)=>{
 const r=headless.damage(attacker,defender,move,field);assert.ok(r.ok,r.error);return r;
};
const frozenA=Object.freeze({...a,stages:Object.freeze([0,0,0,0,0])});
const frozenD=Object.freeze({...d,stages:Object.freeze([0,0,0,0,0])});
const frozenB=Object.freeze({...b});
assert.equal(check(frozenA,frozenD,'Rock Slide',frozenB).max,base.max);
assert.ok(check({...a,status:'brn'},d,'Rock Slide').max<base.max,'Burn weakens physical damage');
assert.ok(check(a,d,'Rock Slide',{...b,reflect:true}).max<base.max,'Reflect');
assert.ok(check(a,d,'Rock Slide',{...b,help:true}).min>base.min,'Helping Hand');
assert.ok(check(a,d,'Rock Slide',{...b,crit:true}).min>base.min,'Critical hit');
assert.ok(check(ghold,floette,'Make It Rain',{...b,screen:true}).max<startDamage.max,'Light Screen');
assert.ok(check(ghold,floette,'Make It Rain',{...b,friend:true}).max<startDamage.max,'Friend Guard');
const rilla={name:'Rillaboom',ability:'Overgrow',item:'',nature:'Adamant',sp:'2 / 32 / 0 / 0 / 0 / 32',hp:100,move1:'High Horsepower',move2:'Grassy Glide'};
assert.deepEqual([check(rilla,a,'High Horsepower').min,check(rilla,a,'High Horsepower').max],[0,0],'Flying immunity');
const grounded=check(rilla,a,'High Horsepower',{...b,gravity:true});
assert.ok(grounded.min>0,'Gravity removes Flying immunity');
const grass=check(rilla,floette,'Grassy Glide');
assert.ok(check(rilla,floette,'Grassy Glide',{...b,terrain:'Grassy'}).min>grass.min,'Grassy Terrain boosts grounded Grass user');
const charizard={name:'Charizard',ability:'Blaze',item:'',nature:'Modest',sp:'2 / 0 / 0 / 32 / 0 / 32',hp:100,move1:'Heat Wave'};
const fire=check(charizard,floette,'Heat Wave');
assert.ok(check(charizard,floette,'Heat Wave',{...b,weather:'Sun'}).min>fire.min,'Sun boosts Fire');
assert.ok(check(charizard,floette,'Heat Wave',{...b,weather:'Rain'}).max<fire.max,'Rain weakens Fire');
assert.equal(headless.damage({...a,sp:'33 / 32 / 0 / 0 / 0 / 0'},d,'Rock Slide',b).ok,false);
assert.equal(headless.damage(a,d,'Spore',b).ok,false);
assert.equal(headless.damage({...a,item:'unknown item'},d,'Rock Slide',b).ok,false);
const absent=require('../site/mechanics.js').create({...catalogue,getCalc:()=>undefined});
assert.equal(absent.damage(a,d,'Rock Slide',b).ok,false,'No fabricated result without engine');

// Independent exhaustive oracle for the ordinary special survival scenario.
// HP and SpD are the only relevant target stats for this matchup. Allocate
// remaining points independently to SpA then Speed, not using redistribute().
let oracleMin=Infinity,oracleChecked=0;
for(let hp=0;hp<=32;hp++)for(let spd=0;spd<=32;spd++){
 const remaining=66-hp-spd,spa=Math.min(32,remaining),spe=Math.min(32,remaining-spa);
 if(spa+spe!==remaining)continue;
 const q={...floette,sp:[hp,0,0,spa,spd,spe].join(' / ')};
 const r=check(ghold,q,'Make It Rain');oracleChecked++;
 if(r.max<r.hp)oracleMin=Math.min(oracleMin,hp+spd);
}
assert.equal(opt.status,'found');
assert.equal(points[0]+points[4],oracleMin,'Optimizer minimum must match independent exhaustive search');
console.log('P0 mechanics QA passed:',JSON.stringify({oracleChecked,oracleMin,baseline:[base.min,base.max],floette:[startDamage.min,startDamage.max],optimized:[opt.r.min,opt.r.max]}));
