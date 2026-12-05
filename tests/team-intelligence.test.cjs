/* Internal consistency and regression tests, not independent source verification. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const intel=require('../site/team-intelligence.js');
const html=fs.readFileSync(path.join(__dirname,'../site/index.html'),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const seed=js.match(/const SEED=(\[[^\n]*\]);/)[1];
function slice(a,b){const x=js.indexOf(a),y=js.indexOf(b,x+1);assert.ok(x>=0&&y>x,'Missing catalogue boundary '+a);return js.slice(x,y);}
const pure=slice('const TYPE_CHART=','const MEGA_ROSTER')+slice('const MEGA_ROSTER','function renderFormControl')+slice('function parseSP','function renderRoleSpreads')+slice('const BASE_STATS=','function renderNatureControl')+slice('const MOVE_NAMES=','const BUILD_STEPS=');
const lib=new Function("const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');const SEED="+seed+";"+pure+"return {api:{form:exactForm,learn:learnableMoves,move:moveInfo,items:availableItems,abilities:abilityOptions,mega:megaAbilities,parse:parseSP,valid:validSP,nature:natureName,stats:calculatedStats,family:familyKey},forms:FORM_GROUPS.flat(),baseStats,abilityList,knownTypes};")();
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
console.log('Catalogue consistency:',forms.length,'forms; team intelligence regression checks passed.');
