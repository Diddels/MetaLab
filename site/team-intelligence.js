/* MetaLab v0.4 — evidence-based team intelligence.
 * Only selected, recognised moves and abilities count as configured capabilities.
 * This module is deliberately independent of the damage engine and has no AI calls.
 */
(function(root){
'use strict';
const key=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const list=s=>new Set(s.split('|').map(key));
const groups={
 tailwind:list('Tailwind'),room:list('Trick Room'),speed:list('Icy Wind|Electroweb|Thunder Wave|Glare|Scary Face|String Shot|Rock Tomb|Bulldoze|Low Sweep|Pounce|Cotton Spore|Quash|After You'),
 pivot:list('U-turn|Volt Switch|Flip Turn|Parting Shot|Baton Pass|Chilly Reception|Teleport'),
 protect:list('Protect|Detect|Spiky Shield|Baneful Bunker|King’s Shield|Obstruct|Silk Trap|Burning Bulwark'),
 redirect:list('Follow Me|Rage Powder'),disrupt:list('Fake Out|Taunt|Encore|Disable|Spore|Sleep Powder|Will-O-Wisp|Thunder Wave|Glare|Yawn|Haze|Clear Smog|Snarl|Parting Shot|Charm|Feather Dance|Knock Off'),
 setup:list('Swords Dance|Nasty Plot|Dragon Dance|Calm Mind|Bulk Up|Quiver Dance|Shell Smash|Iron Defense|Agility|Belly Drum|Coil|Growth|Shift Gear|Victory Dance|Work Up|Curse'),
 recovery:list('Recover|Roost|Slack Off|Synthesis|Moonlight|Morning Sun|Strength Sap|Life Dew|Heal Pulse|Rest|Wish|Milk Drink'),
 guard:list('Wide Guard|Quick Guard|Reflect|Light Screen|Aurora Veil|Helping Hand'),
 rain:list('Rain Dance'),sun:list('Sunny Day'),sand:list('Sandstorm'),snow:list('Snowscape'),
 grassy:list('Grassy Terrain'),electric:list('Electric Terrain'),psychic:list('Psychic Terrain'),misty:list('Misty Terrain')
};
const weather=[
 ['Rain','rain','Drizzle',['Swift Swim','Rain Dish','Hydration','Dry Skin'],['Weather Ball','Thunder','Hurricane']],
 ['Sun','sun','Drought',['Chlorophyll','Solar Power','Flower Gift','Harvest'],['Solar Beam','Solar Blade','Weather Ball']],
 ['Sand','sand','Sand Stream',['Sand Rush','Sand Force','Sand Veil'],[]],
 ['Snow','snow','Snow Warning',['Slush Rush','Snow Cloak','Ice Body'],['Aurora Veil','Blizzard']]
];
const terrains=[
 ['Grassy Terrain','grassy','Grassy Surge','Grassy Seed',['Grassy Glide']],
 ['Electric Terrain','electric','Electric Surge','Electric Seed',['Rising Voltage']],
 ['Psychic Terrain','psychic','Psychic Surge','Psychic Seed',['Expanding Force']],
 ['Misty Terrain','misty','Misty Surge','Misty Seed',[]]
];
const roleLabels={physical:'Physical attacker',special:'Special attacker',mixed:'Mixed attacker',bulkyphysical:'Bulky physical attacker',bulkyspecial:'Bulky special attacker',sweeper:'Setup attacker',pivot:'Pivot',support:'Support',fastsupport:'Fast support',physicalwall:'Physical wall',specialwall:'Special wall',tank:'Bulky attacker',redirect:'Redirection',trickroomphysical:'Physical Trick Room attacker',trickroomspecial:'Special Trick Room attacker',trickroomsupport:'Trick Room setter'};
function analyse(team,api,format='Doubles',declared=''){
 const doubles=format==='Doubles';
 const members=team.flatMap((p,i)=>{
  if(!p?.name?.trim())return [];
  const f=api.form(p.name),legal=new Set(api.learn(p.name).map(key)),seen=new Set(),moves=[];
  const itemOK=!p.item||api.items(p.name).some(x=>key(x)===key(p.item));
  for(const name of [p.move1,p.move2,p.move3,p.move4]){
   const k=key(name),m=api.move(name);
   if(!k||seen.has(k)||!legal.has(k)||!m||p.item==='Assault Vest'&&m.category==='status')continue;
   seen.add(k);moves.push(m);
  }
  const ability=api.abilities(p.name).find(a=>key(a)===key(p.ability))||'';
  const mega=f?.stone&&key(f.stone)===key(p.item)?api.mega(p.name)[0]||'':'';
  const pts=api.parse(p.sp||''),validPoints=api.valid(pts),validNature=!!p.nature&&api.nature(p.nature);
  const stats=f&&validPoints?api.stats(p.name,pts,p.nature||''):null;
  const has=g=>moves.some(m=>groups[g]?.has(key(m.name)));
  const tags=[],physical=moves.filter(m=>m.category==='physical'),special=moves.filter(m=>m.category==='special');
  if(physical.length)tags.push('Physical offense');if(special.length)tags.push('Special offense');
  if(has('room'))tags.push('Trick Room setter');
  if(has('tailwind')||has('speed'))tags.push('Speed control');
  if(has('pivot'))tags.push('Pivot move');if(doubles&&has('redirect'))tags.push('Redirection');
  if(has('setup'))tags.push('Setup');if(has('disrupt'))tags.push('Disruption');
  if(has('recovery'))tags.push('Recovery');
  if(ability==='Intimidate'||mega==='Intimidate')tags.push('Intimidate');
  const incomplete=[];if(!f)incomplete.push('Review form');if(!ability)incomplete.push('Choose ability');if(!validNature)incomplete.push('Choose nature');if(!validPoints||pts.reduce((a,b)=>a+b,0)!==66)incomplete.push('Review Stat Points');if(moves.length<4)incomplete.push(moves.length+'/4 recognised moves');if(!itemOK||f?.stone&&key(f.stone)!==key(p.item))incomplete.push('Review item / Mega Stone');
  return [{i,p,f,moves,ability,mega,stats,pts,itemOK,tags,incomplete,physical,special,has}];
 });
 const names=ms=>ms.map(m=>m.i);
 const find=fn=>members.filter(fn);
 const byMove=g=>find(m=>m.has(g));
 const evidence=(m,labels)=>({slot:m.i,labels:labels.filter(Boolean)});
 const moveEvidence=(m,g)=>m.moves.filter(x=>groups[g]?.has(key(x.name))).map(x=>x.name);
 const cap=(title,ms,reason,detail)=>({title,slots:names(ms),reason,detail:detail||'',status:ms.length?'present':members.length===6&&members.every(m=>!m.incomplete.length)?'missing':'unknown'});
 const capabilities=[
 cap('Physical damage',find(m=>m.physical.length),'Selected physical attacks'),
 cap('Special damage',find(m=>m.special.length),'Selected special attacks'),
 cap('Speed control',find(m=>m.has('tailwind')||m.has('room')||m.has('speed')),'Selected speed-changing moves; Trick Room counts'),
 cap('Switching / pivoting',byMove('pivot'),'Selected switching moves, not a defensive bulk rating'),
 cap('Priority attacks',find(m=>m.moves.some(x=>x.category!=='status'&&x.priority>0)),'Moves with positive base priority; conditional priority is not counted'),
 cap('Disruption',byMove('disrupt'),'Selected disruption moves'),
 cap('Setup threats',byMove('setup'),'Selected stat-boosting moves; not a proven win condition'),
 cap('Recovery',byMove('recovery'),'Selected healing moves')
 ];
 if(doubles){capabilities.push(cap('Redirection',byMove('redirect'),'Selected Follow Me or Rage Powder'),cap('Protection / team support',find(m=>m.has('protect')||m.has('guard')),'Selected protection or support moves'));}
 const archetypes=[];
 const add=(title,setters,partners,reason)=>{if(setters.length)archetypes.push({title,slots:[...new Set([...setters,...partners])],status:partners.length?'linked':'signal',reason});};
 const room=byMove('room'),tail=byMove('tailwind'),attackers=find(m=>m.physical.length+m.special.length>0);
 const slow=attackers.filter(m=>!room.includes(m)&&((m.p.role||'').startsWith('trickroom')||m.stats&&m.stats[5]<=85));
 add('Trick Room',names(room),names(slow),'Trick Room selected'+(slow.length?' with a slow or designated Trick Room attacker.':' — no separate slow attacker identified yet.'));
 add('Tailwind offense',names(tail),names(attackers.filter(m=>!tail.includes(m))),'Tailwind selected; other attackers may benefit.');
 for(const [title,g,ability,benefits,moveBenefits] of weather){
  const setters=find(m=>m.has(g)||m.ability===ability||m.mega===ability);
  const partners=find(m=>!setters.includes(m)&&(benefits.includes(m.ability)||benefits.includes(m.mega)||m.moves.some(x=>moveBenefits.includes(x.name))));
  add(title,names(setters),names(partners),'Selected weather setter'+(partners.length?' and matching ability / move synergy.':'; no explicit partner synergy detected.'));
 }
 for(const [title,g,ability,item,benefits] of terrains){
  const setters=find(m=>m.has(g)||m.ability===ability||m.mega===ability);
  const partners=find(m=>!setters.includes(m)&&(m.itemOK&&m.p.item===item||m.moves.some(x=>benefits.includes(x.name))));
  add(title,names(setters),names(partners),'Selected terrain setter'+(partners.length?' and matching seed / move.':'; no explicit partner synergy detected.'));
 }
 if(doubles){
  const don=find(m=>api.family(m.p.name)==='dondozo'),tats=find(m=>api.family(m.p.name)==='tatsugiri'&&m.ability==='Commander');
  if(don.length&&tats.length)add('Dondozo + Tatsugiri',names(don),names(tats),'Both species selected with Commander configured.');
 }
 const setup=byMove('setup'),support=find(m=>m.has('redirect')&&doubles||m.has('guard')||m.has('disrupt'));
 add('Setup offense',names(setup),names(support.filter(m=>!setup.includes(m))),'Selected boosting moves'+(support.some(m=>!setup.includes(m))?' with separate support.':'; support not identified.'));
 const fast=attackers.filter(m=>m.stats&&m.stats[5]>=140),pivots=byMove('pivot');
 if(attackers.length>=3&&fast.length>=2)add('Fast offense',names(fast),names(tail.filter(m=>!fast.includes(m))),'Several configured attackers, including two with at least 140 displayed Speed (heuristic).');
 if(attackers.length>=2&&pivots.length&&support.length)add('Balance',names(pivots),names(attackers.filter(m=>!pivots.includes(m))),'Offense, switching and support moves coexist; possible balance structure.');
 const links=[];
 for(const a of archetypes.filter(a=>a.status==='linked'))links.push({title:a.title,slots:a.slots,reason:a.reason});
 const missing=members.flatMap(m=>m.incomplete.map(reason=>({slot:m.i,reason})));
 return {members,capabilities,archetypes,links,missing,declared,format};
}
/* Offensive coverage uses actual selected attacks, never all learnable moves.
 * The chart is a type-only baseline, not a damage estimate. Skip moves with
 * special/variable typing or fixed damage rather than inventing effectiveness.
 */
const nonstandardCoverage=list('Freeze-Dry|Flying Press|Weather Ball|Terrain Pulse|Revelation Dance|Judgment|Multi-Attack|Techno Blast|Aura Wheel|Raging Bull|Ivy Cudgel|Tera Blast|Hidden Power|Natural Gift|Nature Power|Struggle|Night Shade|Seismic Toss|Dragon Rage|Sonic Boom|Super Fang|Ruination|Endeavor|Final Gambit|Psywave|Counter|Mirror Coat|Metal Burst|Comeuppance|Fissure|Guillotine|Horn Drill|Sheer Cold|Bide|Pain Split|Transform|Metronome|Copycat|Mirror Move|Assist|Sleep Talk|Me First');
function selectedCoverage(analysis,defenderTypes,multiplier){
 if(!defenderTypes?.length)return {hits:[],neutral:[],skipped:[],known:false};
 const hits=[],neutral=[],skipped=[];
 for(const m of analysis.members){
  for(const move of m.moves){
   if(move.category==='status')continue;
   if(nonstandardCoverage.has(key(move.name))||!(move.power>0)||!move.type){skipped.push({slot:m.i,move:move.name});continue;}
   const mult=multiplier(move.type,defenderTypes);
   if(!Number.isFinite(mult))continue;
   const hit={slot:m.i,move:move.name,type:move.type,mult,stab:!!m.f?.types?.includes(move.type)};
   if(mult>1)hits.push(hit);else if(mult===1)neutral.push(hit);
  }
 }
 hits.sort((a,b)=>b.mult-a.mult||Number(b.stab)-Number(a.stab)||a.slot-b.slot);
 return {hits,neutral,skipped,known:true};
}
const api={analyse,roleLabels,selectedCoverage};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(root)root.MetaLabIntelligence=api;
})(typeof window!=='undefined'?window:null);
