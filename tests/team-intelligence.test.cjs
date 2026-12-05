/* Internal consistency and regression tests, not independent source verification. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const intel=require('../site/team-intelligence.js');
const html=fs.readFileSync(path.join(__dirname,'../site/index.html'),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const seed=js.match(/const SEED=(\[[^\n]*\]);/)[1];
function slice(a,b){const x=js.indexOf(a),y=js.indexOf(b,x+1);assert.ok(x>=0&&y>x,'Missing catalogue boundary '+a);return js.slice(x,y);}
const pure=slice('const TYPE_CHART=','const MEGA_ROSTER')+slice('const MEGA_ROSTER','function renderFormControl')+slice('function parseSP','function renderRoleSpreads')+slice('const BASE_STATS=','function renderNatureControl')+slice('const MOVE_NAMES=','const BUILD_STEPS=');
const lib=new Function("const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');const SEED="+seed+";"+pure+"return {api:{form:exactForm,learn:learnableMoves,move:moveInfo,items:availableItems,abilities:abilityOptions,mega:megaAbilities,parse:parseSP,valid:validSP,nature:natureName,stats:calculatedStats,family:familyKey},forms:FORM_GROUPS.flat(),baseStats,abilityList,knownTypes,typeMultiplier};")();
const {api,forms,baseStats,abilityList,knownTypes}=lib;
assert.equal(new Set(forms.map(f=>f.name)).size,forms.length,'Duplicate canonical form names');
for(const f of forms){
 const stats=baseStats(f.name);
 assert.ok(stats?.length===6&&stats.every(n=>Number.isInteger(n)&&n>=1&&n<=255),'Invalid base stats: '+f.name);
 assert.ok(knownTypes(f.types),'Invalid typing: '+f.name);
 assert.ok(abilityList(f.name).length,'Missing ability pool: '+f.name);
 assert.ok(api.learn(f.name).length&&api.learn(f.name).every(n=>api.move(n)),'Missing learnset or move metadata: '+f.name);
 assert.ok(!f.stone||api.items(f.name).includes(f.stone),'Missing compatible stone: '+f.name);
}
const make=(name,ability,moves=[],extra={})=>({name,ability,nature:'Adamant',sp:'32 / 32 / 2 / 0 / 0 / 0',...Object.fromEntries(moves.map((v,i)=>['move'+(i+1),v])),...extra});
const analyse=(team,format='Doubles')=>intel.analyse(team,api,format);
const terrain=[make('Rillaboom','Grassy Surge',['Fake Out','Grassy Glide','U-turn','Protect']),make('Sneasler','Unburden',['Close Combat','Dire Claw','Protect','Fake Out'],{item:'Grassy Seed'})];
const original=JSON.stringify(terrain),a=analyse(terrain);
assert.equal(JSON.stringify(terrain),original,'Analysis must not mutate builds');
assert.ok(a.archetypes.some(x=>x.title==='Grassy Terrain'&&x.status==='linked'));
assert.equal(a.capabilities.find(x=>x.title==='Priority attacks').status,'present');
assert.equal(a.capabilities.find(x=>x.title==='Special damage').status,'unknown');
assert.equal(a.members[1].incomplete.length,0);
const b=analyse([make('Farigiraf','Armor Tail',['Trick Room','Psychic','Protect','Helping Hand']),make('Torkoal','Drought',['Eruption','Heat Wave','Protect','Earth Power'],{role:'trickroomspecial'})]);
assert.ok(b.archetypes.some(x=>x.title==='Trick Room'&&x.status==='linked'));
assert.equal(b.capabilities.find(x=>x.title==='Speed control').status,'present');
const don=[make('Dondozo','Unaware',['Order Up']),make('Tatsugiri','Commander',['Muddy Water'])];
assert.ok(analyse(don).archetypes.some(x=>x.title==='Dondozo + Tatsugiri'));
assert.ok(!analyse(don,'Singles').archetypes.some(x=>x.title==='Dondozo + Tatsugiri'));
assert.ok(!analyse(don,'Singles').capabilities.some(x=>x.title==='Redirection'));
const blank=analyse([{name:'Sneasler',sp:''}]);
assert.ok(blank.members[0].incomplete.length>=3);
assert.ok(blank.capabilities.every(x=>x.status==='unknown'));
const bad=analyse([make('Sneasler','Fake ability',['Spore','Close Combat','Close Combat','Protect'],{item:'Assault Vest'})]);
assert.equal(bad.members[0].moves.length,1);
assert.equal(bad.members[0].ability,'');
assert.equal(analyse([]).members.length,0);
const mega=analyse([make('Charizard-Mega-Y','Blaze',['Heat Wave'],{item:'Charizardite Y'})]);
assert.ok(mega.archetypes.some(x=>x.title==='Sun'));
assert.ok(!analyse([make('Charizard-Mega-Y','Blaze',['Heat Wave'])]).archetypes.some(x=>x.title==='Sun'));

const cover=(team,types)=>intel.selectedCoverage(analyse(team),types,lib.typeMultiplier);
const rillaboom=make('Rillaboom','Grassy Surge',['Fake Out','Wood Hammer','Grassy Glide','High Horsepower']);
const before=JSON.stringify(rillaboom);
const raichuY=cover([rillaboom],api.form('Raichu-Mega-Y').types);
assert.ok(raichuY.hits.some(h=>h.slot===0&&h.move==='High Horsepower'&&h.mult===2&&!h.stab),'Rillaboom Ground coverage vs Raichu Y');
assert.ok(!raichuY.hits.some(h=>h.move==='Wood Hammer'),'Neutral Grass is not super effective against Electric');
assert.equal(JSON.stringify(rillaboom),before,'Coverage must not modify the team');
assert.equal(cover([{...rillaboom,move4:'Protect'}],['Electric']).hits.length,0,'Removing High Horsepower removes the coverage');
assert.ok(cover([rillaboom],['Fire','Steel']).hits.some(h=>h.move==='High Horsepower'&&h.mult===4),'Dual typing 4x coverage');
assert.ok(!cover([rillaboom],['Electric','Flying']).hits.some(h=>h.move==='High Horsepower'),'Ground immunity from Flying type');
assert.equal(cover([make('Sneasler','Unburden',['High Horsepower'])],['Electric']).hits.length,api.learn('Sneasler').includes('High Horsepower')?1:0,'Catalogue learnset restricts coverage');
assert.equal(cover([make('Rillaboom','Grassy Surge',['Spore','Headlong Rush','Protect'])],['Electric']).hits.length,0,'Invalid moves and status moves do not count');
assert.equal(cover([{name:'Rillaboom',sp:''}],['Water']).hits.length,0,'Do not assume STAB moves for empty builds');
assert.ok(cover([rillaboom],['Water']).hits.some(h=>h.move==='Wood Hammer'&&h.stab&&h.mult===2),'Selected STAB attacks still count');
assert.equal(cover([rillaboom],null).known,false);
assert.ok(intel.selectedCoverage({members:[{i:0,f:{types:['Ice']},moves:[{name:'Freeze-Dry',type:'Ice',category:'special',power:70}]}]},['Water'],lib.typeMultiplier).skipped.length===1,'Special move effectiveness is excluded, not guessed');

console.log('Catalogue consistency:',forms.length,'forms; team intelligence regression checks passed.');
