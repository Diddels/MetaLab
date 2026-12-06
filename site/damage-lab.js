/* MetaLab Damage Calculator and Build Optimizer. Pinned Smogon Champions engine (MIT), gen 0.
   No guessed numerical damage when the engine or a required record is unavailable. */
(() => {
'use strict';
const fields6=['HP','Atk','Def','SpA','SpD','Spe'];
const modes={quick:'Quick Calc',compare:'Compare',team:'Team Matchups'};
const copy=p=>JSON.parse(JSON.stringify(p));
const formNames=FORM_GROUPS.flat().map(f=>f.name);
const getStore=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const setStore=(key,v)=>{try{localStorage.setItem(key,JSON.stringify(v));}catch{}};
let lab=null, undo=null, coachEnabled=getStore('metalab-coach-tips',false)===true;
let saved=getStore('metalab-benchmarks-v1',[]);if(!Array.isArray(saved))saved=[];
const {engine,damage,legalCalcMoves,sanitizeCalcMoves,pct,odds,makePokemon}=window.MetaLabMechanics.create({getCalc:()=>window.calc,id,exactForm,formsFor,baseStats,parseSP,validSP,natureName,megaAbilities,canonicalItem,availableItems,itemForms,displayName,calculatedStats,MOVE_FIELDS,moveInfo,learnableMoves});
function calcBuild(name,role=''){
 const f=exactForm(name);const p={...blank(),name:f?.name||name,hp:100,status:'',stages:[0,0,0,0,0],abilityOn:false,sourceSlot:-1,role};
 const bs=baseStats(p.name);
 if(!role)role=bs&&bs[1]>=bs[3]?'physical':'special';
 p.role=role;p.buildOrigin='Editable role-template starting point; default ability, nature and moves are assumptions, not an observed tournament build.';const preset=ROLE_SPREADS.find(x=>x.role===role);if(preset)p.sp=preset.points.join(' / ');
 p.nature=natureSuggestions(p)[0]||'Hardy';p.ability=defaultAbility(p.name);
 if(!p.ability)p.ability=abilityOptions(p.name)[0]||'';
 if(f?.stone)p.item=f.stone;
 const options=legalCalcMoves(p,true);
 const historical=historicalMoves(p.name,state.format).map(x=>x[0]).filter(n=>options.includes(n));
 const rec=roleMoves(p,state.format,'').map(x=>x.name).filter(n=>options.includes(n));
 [...new Set([...historical,...rec,...options])].slice(0,4).forEach((n,i)=>p[MOVE_FIELDS[i]]=n);
 return p;
}
function fromTeam(i){
 const p=current().team[i];return sanitizeCalcMoves({...copy(p),hp:100,status:'',stages:[0,0,0,0,0],abilityOn:false,sourceSlot:i,sourceName:p.name,sourceFormat:state.format,sourceBuild:JSON.stringify(p),buildOrigin:'Copy of your saved team build; blank Stat Points calculate as zero, unspecified nature as neutral. Review incomplete fields.'});
}
function loadHistory(p){
 const q=calcBuild(p.name,p.role),items=historicalItems(p.name,state.format),moves=historicalMoves(p.name,state.format);
 if(!exactForm(p.name)?.stone){const r=items.find(([n])=>!ALL_MEGA_STONES.includes(n));if(r)q.item=r[0];}
 const selected=moves.filter(([n])=>q.item!=='Assault Vest'||moveInfo(n)?.category!=='status').slice(0,4);
 if(selected.length){MOVE_FIELDS.forEach(k=>q[k]='');selected.forEach(([n],i)=>q[MOVE_FIELDS[i]]=n);}
 q.sourceSlot=-1;q.buildOrigin='Historical '+state.format.toLowerCase()+' choices combined with a role template; not an observed joint M-D set.';return sanitizeCalcMoves(q);
}
function emptyCombatant(){return {...blank(),name:'',hp:100,status:'',stages:[0,0,0,0,0],abilityOn:false,sourceSlot:-1};}
function fresh(){
 return {mode:'quick',a:emptyCombatant(),d:emptyCombatant(),second:emptyCombatant(),move:'',move2:'',battle:{format:state.format,weather:'',terrain:'',reflect:false,screen:false,veil:false,friend:false,help:false,crit:false,gravity:false,tailA:false,tailB:false,trick:false,singleTarget:false},goal:'survive',solution:null,comparison:'items',savedText:'',matrix:null,calculated:false,teamMode:'matrix',resultTab:'main'};
}
function clearResults(){lab.calculated=false;lab.solution=null;lab.matrix=null;lab.resultTab='main';}
function calculationReady(){
 if(lab.mode==='team'&&lab.teamMode==='matrix')return current().team.some(p=>p.name);
 return !!(lab.a.name&&lab.d.name&&lab.move&&(lab.mode!=='team'||lab.second.name&&lab.move2));
}
function calculateNow(){
 if(!calculationReady())return;
 lab.calculated=true;lab.resultTab='main';if(lab.mode==='team'&&lab.teamMode==='matrix')computeMatrix();if(lab.mode==='optimize'&&lab.goal!=='multi')lab.solution=lab.goal==='item'?itemSearch():searchBenchmark(lab.goal,lab.a,lab.d,lab.move,lab.battle);renderResults();
 $('lab-results')?.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function selectControl(label,options,value,fn){
 const box=el('label',label,'lab-field'),s=el('select');s.setAttribute('aria-label',label);for(const [v,t] of options){const o=el('option',t);o.value=v;s.append(o);}s.value=String(value??'');s.onchange=()=>fn(s.value);box.append(s);return box;
}
function checkControl(label,on,fn){const l=el('label',undefined,'lab-check'),i=el('input');i.type='checkbox';i.setAttribute('aria-label',label);i.checked=!!on;i.onchange=()=>fn(i.checked);l.append(i,document.createTextNode(label));return l;}
function numberControl(label,value,min,max,fn){const l=el('label',label,'lab-field'),i=el('input');i.type='number';i.setAttribute('aria-label',label);i.min=min;i.max=max;i.step=1;i.value=value;i.onchange=()=>{const v=Number(i.value);if(Number.isInteger(v)&&v>=min&&v<=max)fn(v);else i.value=value;};l.append(i);return l;}
function speciesControl(p,change){
 const box=el('div',undefined,'lab-species'),q=el('input'),s=el('select');q.type='search';q.placeholder='Search Pokémon / forms';q.setAttribute('aria-label','Filter Pokémon');s.setAttribute('aria-label','Select Pokémon');
 const fill=()=>{s.replaceChildren();const placeholder=el('option','Choose Pokémon…');placeholder.value='';s.append(placeholder);const text=id(q.value);for(const n of formNames.filter(n=>!text||id(n).includes(text)||id(displayName(n)).includes(text)||n===p.name)){const o=el('option',displayName(n));o.value=n;s.append(o);}s.value=p.name;};
 q.oninput=fill;s.onchange=()=>change(s.value?calcBuild(s.value):emptyCombatant());box.append(q,s);fill();return box;
}
function updateOutput(){
 const refresh=lab.calculated&&calculationReady()&&(lab.mode==='quick'||lab.mode==='compare'||lab.mode==='team'&&lab.teamMode==='pair');
 if(refresh){lab.solution=null;lab.matrix=null;}else clearResults();for(const box of document.querySelectorAll('#damageLab .lab-build-summary')){const p=lab[box.dataset.combatant];if(!p)continue;box.firstElementChild.textContent=(p.nature||'Neutral')+' · '+(p.item||'No item');box.lastElementChild.textContent=spreadSummary(parseSP(p.sp||'')||[0,0,0,0,0,0])||'0 Stat Points';}renderResults();}
function combatant(key,title){
 const p=lab[key],card=el('section',undefined,'lab-combatant '+(key==='d'?'lab-defense':'lab-offense'));
 const head=el('div',undefined,'lab-poke-head');head.append(p.name?pokemonSprite(p.name,'','team'):el('span',key==='d'?'🛡':'⚔','lab-empty-icon'),el('h3',title+(p.name?' · '+displayName(p.name):'')));card.append(head);
 for(const t of exactForm(p.name)?.types||[])card.append(typePill(t));
 const change=q=>{lab[key]=q;if(key==='a')lab.move='';if(key==='second')lab.move2='';clearResults();renderDamageLab();};
 card.append(speciesControl(p,change));
 if(state.format==='Doubles'&&window.openCompetitiveBuilds)card.append(btn('Load competitive build',()=>window.openCompetitiveBuilds(p.name,patch=>change({...emptyCombatant(),...patch}))));
 if(p.notes?.startsWith('Tournament baseline:')){const detail=el('details');detail.append(el('summary','Competitive source & assumptions'),el('p',p.notes),el('small','Damage uses the current editable values, not the original sheet. Mega calculations assume the selected Mega form is active.'));card.append(detail);}
 const team=current().team.map((x,i)=>[String(i),x.name?'Slot '+(i+1)+' · '+displayName(x.name):'']).filter(x=>x[1]);
 card.append(selectControl('Load from my team',[['','Choose a team member…'],...team],p.sourceSlot>=0?String(p.sourceSlot):'',v=>{if(v!=='')change(fromTeam(Number(v)));}));
 if(!p.name){card.append(el('p','Pick a Pokémon or load one from your team.','lab-placeholder'));return card;}
 const quick=el('div',undefined,'lab-build-summary');quick.dataset.combatant=key;quick.append(el('strong',(p.nature||'Neutral')+' · '+(p.item||'No item')),el('small',spreadSummary(parseSP(p.sp||'')||[0,0,0,0,0,0])||'0 Stat Points'));card.append(quick);if(p.buildOrigin)card.append(el('small',p.buildOrigin,'muted'));
 const advanced=el('details',undefined,'lab-advanced');advanced.append(el('summary','Advanced build settings'));const h=btn('Load historical choices',()=>change(loadHistory(p)));advanced.append(h,el('small','Historical choices + role template; not a verified complete M-D set.'));
 const g=el('div',undefined,'lab-grid');
 const ability=exactForm(p.name)?.stone?megaAbilities(p.name):abilityOptions(p.name);
 g.append(selectControl('Ability',[['','Unspecified / none'],...ability.map(a=>[a,a])],exactForm(p.name)?.stone?ability[0]:p.ability,v=>{p.ability=v;updateOutput();}),selectControl('Item',[['','None'],...availableItems(p.name).map(n=>[n,n])],p.item,v=>{const oldName=p.name,oldItem=p.item;if(!changeHeldItem(p,v)){renderDamageLab();return;}sanitizeCalcMoves(p);if(p.name!==oldName||(oldItem==='Assault Vest')!==(p.item==='Assault Vest')){const refresh=lab.calculated;clearResults();lab.calculated=refresh&&calculationReady()&&(lab.mode==='quick'||lab.mode==='compare'||lab.mode==='team'&&lab.teamMode==='pair');renderDamageLab();}else updateOutput();}),selectControl('Nature',Object.keys(NATURES).map(n=>[n,natureLabel(n)]),natureName(p.nature)||'Hardy',v=>{p.nature=v;updateOutput();}));
 const conditions=el('div',undefined,'lab-grid');conditions.append(numberControl('Current HP %',p.hp||100,1,100,v=>{p.hp=v;updateOutput();}),selectControl('Status',[['','None'],['brn','Burn'],['par','Paralysis'],['psn','Poison'],['tox','Bad poison'],['slp','Sleep'],['frz','Freeze']],p.status,v=>{p.status=v;updateOutput();}),checkControl('Conditional ability active',p.abilityOn,v=>{p.abilityOn=v;updateOutput();}));
 card.append(g);advanced.append(conditions);
 const detail=el('details');detail.append(el('summary','Stat stages and moves'));
 const points=parseSP(p.sp||'')||[0,0,0,0,0,0],spGrid=el('div',undefined,'lab-grid lab-sp-grid'),note=el('small',points.reduce((a,b)=>a+b,0)+' / 66 points');
 fields6.forEach((s,i)=>spGrid.append(numberControl(s,points[i],0,32,v=>{const next=parseSP(p.sp||'')||points.slice();next[i]=v;p.sp=next.join(' / ');note.textContent=next.reduce((a,b)=>a+b,0)+' / 66 points'+(validSP(next)?'':' · Invalid');updateOutput();})));
 card.append(spGrid,note);advanced.append(selectControl('Role template',[['','Choose preset…'],...ROLE_SPREADS.map(r=>[r.id,r.label])],'',v=>{if(v&&applyRoleSpread(p,v)){const refresh=lab.calculated;clearResults();lab.calculated=refresh&&calculationReady()&&(lab.mode==='quick'||lab.mode==='compare'||lab.mode==='team'&&lab.teamMode==='pair');renderDamageLab();}}));
 const boosts=el('div',undefined,'lab-grid');fields6.slice(1).forEach((s,i)=>boosts.append(numberControl(s+' stage',p.stages?.[i]||0,-6,6,v=>{p.stages??=[0,0,0,0,0];p.stages[i]=v;updateOutput();})));detail.append(boosts);
 for(const k of MOVE_FIELDS)detail.append(selectControl('Move '+k.slice(-1),[['','Empty'],...legalCalcMoves(p).filter(n=>!MOVE_FIELDS.some(other=>other!==k&&p[other]===n)).map(n=>[n,n])],p[k],v=>{if(chooseMove(p,k,v)){if(key==='a')lab.move='';if(key==='second')lab.move2='';clearResults();renderDamageLab();}}));
 advanced.append(detail);card.append(advanced);return card;
}
function chosenMove(p,key){
 const legal=legalCalcMoves(p,true);if(lab[key]&&!legal.includes(lab[key]))lab[key]='';
 return lab[key];
}
function moveControl(p,key,label){
 chosenMove(p,key);
 const legal=legalCalcMoves(p,true),selected=bestMoves(p),box=el('label',label,'lab-field'),s=el('select');s.setAttribute('aria-label',label);
 const add=(parent,n,t)=>{const o=el('option',t);o.value=n;parent.append(o);};
 add(s,'','Choose damaging move…');
 if(selected.length){const g=el('optgroup');g.label='Selected moveset';for(const n of selected)add(g,n,n);s.append(g);}
 const rest=legal.filter(n=>!selected.includes(n));
 if(rest.length){const g=el('optgroup');g.label='Other learnable attacks';for(const n of rest)add(g,n,n);s.append(g);}
 s.value=lab[key]||'';s.onchange=()=>{lab[key]=s.value;updateOutput();};box.append(s,el('small',p.name?'Only attacks learnable by '+displayName(preMegaName(p.name))+' are shown.':'Select a Pokémon first.'));return box;
}
function renderDamageRow(root,a,d,m,reverse=false,b=lab.battle){
 const r=damage(a,d,m,b,reverse),card=el('div',undefined,'lab-result');
 card.append(el('strong',m||'No damaging move selected'));
 if(!r.ok){card.append(el('p',r.error,'notice'));root.append(card);return r;}
 card.append(el('div',r.min+'–'+r.max+' HP · '+pct(r.min,r.full)+'–'+pct(r.max,r.full),'lab-big'));
 const inputLine=el('div',undefined,'lab-input-summary');for(const [label,p] of [['Attacker',r.inputs.attacker],['Defender',r.inputs.defender]]){const box=el('div');box.append(el('strong',label+' · '+p.name),el('small',p.nature+' · '+p.item+' · '+p.ability),el('small','Atk '+p.stats.atk+' · Def '+p.stats.def+' · SpA '+p.stats.spa+' · SpD '+p.stats.spd));inputLine.append(box);}card.append(inputLine,el('small',r.inputs.spread?'Doubles spread damage (two targets assumed).':'Single-target damage.'));
 const hpbar=el('div',undefined,'lab-hp'),remaining=el('i'),possible=el('b');
 remaining.style.width=Math.max(0,(r.hp-r.max)/r.full*100)+'%';possible.style.width=Math.max(0,(Math.min(r.hp,r.max)-Math.min(r.hp,r.min))/r.full*100)+'%';hpbar.append(remaining,possible);
 card.append(hpbar,el('small','HP bar: guaranteed remaining (green), possible extra remaining (amber).'));
 const metrics=el('div',undefined,'lab-metrics');for(const [label,value] of [['Raw OHKO',odds(r.ko)],['Raw 2HKO',odds(r.two)]]){const tile=el('div');tile.append(el('small',label),el('strong',value));metrics.append(tile);}card.append(metrics);const details=el('details');details.append(el('summary','Damage rolls & assumptions'));if(r.rolls)details.append(el('small',r.rolls.join(', ')));details.append(el('p','Conditional on connecting; no recovery, Sash/Sturdy survival, follow-up effects or changing battle state.'));card.append(details);
 card.append(btn('Copy result',async()=>{try{await navigator.clipboard.writeText(r.summary+' · raw OHKO '+odds(r.ko));}catch{window.prompt('Copy calculation',r.summary);}}));
 root.append(card);return r;
}
function bestMoves(p){const legal=new Set(legalCalcMoves(p,true));return [...new Set(MOVE_FIELDS.map(k=>p[k]).filter(n=>legal.has(n)))];}
function compareSpeed(root,r){
 if(!r?.ok)return;
 const a=r.speedA,d=r.speedD;
 if(!Number.isFinite(a)||!Number.isFinite(d))return;
 root.append(el('div','Speed: '+displayName(lab.a.name)+' '+a+' · '+displayName(lab.d.name)+' '+d+' · '+(a===d?'Speed tie':displayName((lab.battle.trick?a<d:a>d)?lab.a.name:lab.d.name)+' moves first within the same priority bracket')+(lab.battle.trick?' (Trick Room)':''),'lab-speed'));
}
function compactComparison(root,rows){
 const table=el('table',undefined,'lab-compare-table'),head=el('tr');
 for(const label of ['Option','Damage','Raw OHKO'])head.append(el('th',label));table.append(head);
 for(const [label,r] of rows){const tr=el('tr');tr.append(el('th',label),el('td',r.ok?r.min+'–'+r.max+' HP · '+pct(r.min,r.full)+'–'+pct(r.max,r.full):r.error),el('td',r.ok?odds(r.ko):'—'));table.append(tr);}
 root.append(scrollTable(table),el('small','Raw probabilities conditional on connecting; no recovery or survival effects.'));
}
function comparison(root){
 const m=lab.move,kind=lab.comparison,rows=[];
 if(kind==='moves'){root.append(el('h3','Your attacks'));compactComparison(root,bestMoves(lab.a).map(n=>[n,damage(lab.a,lab.d,n,lab.battle)]));root.append(el('h3','Incoming attacks'));compactComparison(root,bestMoves(lab.d).map(n=>[n,damage(lab.d,lab.a,n,lab.battle,true)]));return;}
 if(kind==='speed'){const r=damage(lab.a,lab.d,m,lab.battle);if(r.ok)compareSpeed(root,r);else root.append(el('p',r.error));return;}
 const options=kind==='items'?['',...new Set([lab.a.item,...recommendItems(lab.a,[],'',lab.battle.format).slice(0,6).map(x=>x.item),'Life Orb','Choice Band','Choice Specs'])].filter(n=>!n||availableItems(lab.a.name).includes(n)):kind==='natures'?[...new Set([lab.a.nature||'Hardy','Adamant','Jolly','Modest','Timid','Brave','Quiet'])]:[preMegaName(lab.a.name),...itemForms(lab.a.name).map(f=>f.name)];
 for(const v of [...new Set(options)]){
  const q=copy(lab.a);if(kind==='items'){if(!changeHeldItem(q,v))continue;}else if(kind==='natures')q.nature=v;else {const form=exactForm(v);if(!form||!applyForm(q,form))continue;}
  rows.push([v?kind==='mega'?displayName(v):v:'No item',damage(q,lab.d,m,lab.battle)]);
 }
 compactComparison(root,rows);
}
// Preserve existing investment unless the objective needs points from elsewhere.
function redistribute(initial,axes,values,target){
 const sp=initial.slice();axes.forEach((i,j)=>sp[i]=values[j]);
 const base=baseStats(target.name)||[0,0,0,0,0,0],primary=base[1]>=base[3]?1:3,secondary=primary===1?3:1;
 const order=[secondary,2,4,0,5,primary].filter(i=>!axes.includes(i));
 let excess=Math.max(0,sp.reduce((a,b)=>a+b,0)-66);
 for(const i of order){const take=Math.min(excess,sp[i]);sp[i]-=take;excess-=take;}
 // If the original used all 66 points, keep the full budget when possible.
 let spare=Math.max(0,initial.reduce((a,b)=>a+b,0)-sp.reduce((a,b)=>a+b,0));
 for(const i of [...order].reverse()){const add=Math.min(spare,32-sp[i]);sp[i]+=add;spare-=add;}
 return sp;
}
function benchmarkMargin(goal,r,b){
 if(goal==='survive')return (r.hp-r.max)/r.hp;
 if(goal==='ko')return (r.min-r.hp)/r.hp;
 const first=b.trick?r.speedD-r.speedA:r.speedA-r.speedD;
 return goal==='underspeed'?-first:first;
}
function benchmarkPass(goal,r,b){const v=benchmarkMargin(goal,r,b);return goal==='ko'?v>=0:v>0;}
function searchBenchmark(goal,a,d,m,b){
 const target=goal==='survive'?d:a,initial=parseSP(target.sp||'');
 if(!validSP(initial))return {error:'Fix the target spread first.'};
 const info=moveInfo(m);if(!info)return {error:'Choose a move.'};
 const baseline=damage(a,d,m,b);if(!baseline.ok)return {error:baseline.error};
 if(benchmarkPass(goal,baseline,b))return {q:copy(target),r:baseline,baseline,status:'already',summary:'Your current build already achieves this goal.'};
 const speed=['speed','underspeed'].includes(goal);
 const defIndex=info.defenseStat==='defense'||info.category==='physical'?2:4;
 const atkIndex=info.attackStat==='defense'||m==='Body Press'?2:info.category==='physical'?1:3;
 // Unusual moves/abilities can depend on additional stats. This remains a
 // bounded, objective-axis search, not an exhaustive search of all six stats.
 const axes=goal==='survive'?[0,defIndex]:speed?[5]:[atkIndex];
 let best={q:copy(target),r:baseline,margin:benchmarkMargin(goal,baseline,b),changed:0},checked=0,invalid=0;
 const diff=sp=>sp.reduce((n,v,i)=>n+Math.abs(v-initial[i]),0);
 for(let cost=0;cost<=32*axes.length;cost++){
  let pass=null;
  for(let x=Math.max(0,cost-32*(axes.length-1));x<=Math.min(32,cost);x++){
   const values=axes.length===2?[x,cost-x]:[x];
   const sp=redistribute(initial,axes,values,target);if(!validSP(sp))continue;
   const q={...copy(target),sp:sp.join(' / ')},r=goal==='survive'?damage(a,q,m,b):damage(q,d,m,b);checked++;
   if(!r.ok){invalid++;continue;}
   const margin=benchmarkMargin(goal,r,b),changed=diff(sp),candidate={q,r,margin,changed,cost};
   if(margin>best.margin||margin===best.margin&&changed<best.changed)best=candidate;
   if(benchmarkPass(goal,r,b)&&(!pass||changed<pass.changed||changed===pass.changed&&margin>pass.margin))pass=candidate;
  }
  if(pass)return {...pass,baseline,status:'found',checked,summary:'Minimum tested '+cost+' SP across '+axes.map(i=>fields6[i]).join(' + ')+' in this search. Other points redistributed as needed; nature and item unchanged.'};
 }
 return {...best,baseline,checked,status:best.margin>benchmarkMargin(goal,baseline,b)?'partial':'notfound',summary:'No guaranteed solution found in '+checked+' candidate spreads'+(invalid?' ('+invalid+' unavailable)':'')+'. Showing the best result found, not proof that every legal build fails.'};
}
function solutionPanel(root,sol,key){
 if(!sol)return;if(sol.error){root.append(el('p','Calculation unavailable: '+sol.error,'notice'));return;}
 const originalBuild=lab[key];
 if(sol.status)root.append(el('h3',({already:'Already achieved',found:'Solution found',partial:'Partial improvement',notfound:'No solution found in this search'})[sol.status]||'Recommendation'));
 if(sol.r&&sol.baseline){
  const before=sol.baseline,after=sol.r,table=el('table',undefined,'lab-compare-table'),h=el('tr');for(const v of ['','Current','Recommended'])h.append(el('th',v));table.append(h);
  const a=parseSP(originalBuild.sp||''),b=parseSP(sol.q.sp||'');
  const rows=fields6.map((v,i)=>[v+' SP',a?.[i]??'—',b?.[i]??'—']);
  rows.push(['Item',originalBuild.item||'None',sol.q.item||'None'],['Damage',before.min+'–'+before.max+' HP ('+pct(before.min,before.full)+'–'+pct(before.max,before.full)+')',after.min+'–'+after.max+' HP ('+pct(after.min,after.full)+'–'+pct(after.max,after.full)+')'],['Raw OHKO',odds(before.ko),odds(after.ko)],['Speed (A / D)',before.speedA+' / '+before.speedD,after.speedA+' / '+after.speedD]);
  for(const row of rows){const tr=el('tr');row.forEach((v,i)=>tr.append(el(i?'td':'th',String(v))));table.append(tr);}root.append(scrollTable(table));
 }
 root.append(el('div',sol.summary,'lab-speed'),el('p',spreadSummary(parseSP(sol.q.sp))+' · '+(sol.q.item||'No item')+' · '+(sol.q.nature||'Neutral')));
 if(sol.r)root.append(el('p',sol.r.summary+' · Speed '+sol.r.speedA+' / '+sol.r.speedD));
 root.append(btn('Test in damage calculator',()=>{lab[key]=copy(sol.q);switchTool('quick',true);},'primary'));
 const original=current().team[sol.q.sourceSlot];if(sol.q.sourceFormat===state.format&&original?.name===sol.q.sourceName&&original.name===sol.q.name&&JSON.stringify(original)===sol.q.sourceBuild)root.append(btn('Take me there · apply to team',()=>{if(JSON.stringify(current().team[sol.q.sourceSlot])!==sol.q.sourceBuild){root.append(el('p','Team build changed; reload it and calculate again.','notice'));return;}applyTeamChange(sol.q.sourceSlot,{sp:sol.q.sp,nature:sol.q.nature,item:sol.q.item},'Calculator benchmark');},'primary'));
}
function itemSearch(){
 const q=lab.d,items=[...new Set([q.item,'',...recommendItems({...q,itemGoal:'survive',threatType:moveInfo(lab.move)?.type,threatClass:moveInfo(lab.move)?.category},[], '',lab.battle.format).map(r=>r.item)])].filter(n=>!n||availableItems(q.name).includes(n));
 const baseline=damage(lab.a,lab.d,lab.move,lab.battle);if(!baseline.ok)return {error:baseline.error};
 let best={q:copy(q),r:baseline,summary:'Current item is at least as good as the tested alternatives.'};for(const n of items){const p=copy(q);if(!changeHeldItem(p,n)||p.name!==q.name)continue;const r=damage(lab.a,p,lab.move,lab.battle);if(r.ok&&(!best||r.max/r.hp<best.r.max/best.r.hp))best={q:p,r,summary:'Lowest raw worst-roll damage among '+items.length+' candidate items; does not model Focus Sash survival.'};}
 return {...best,baseline};
}
function optimize(root){
 
 root.append(el('p','Searches relevant Stat Points and redistributes other points if needed. Nature and item stay fixed except for the defensive item goal. Raw damage assumes the hit connects; no Sash/Sturdy/Endure, recovery or follow-up effects. Speed goals compare within the same move-priority bracket.'));
 if(lab.goal==='multi'){multiBenchmarks(root);return;}
 root.append(el('h3','Current matchup'));renderDamageRow(root,lab.a,lab.d,lab.move);
 solutionPanel(root,lab.solution,['survive','item'].includes(lab.goal)?'d':'a');
}
function snapshot(){return {a:copy(lab.a),d:copy(lab.d),move:lab.move,battle:copy(lab.battle),title:displayName(lab.a.name)+' '+lab.move+' → '+displayName(lab.d.name),goal:lab.goal};}
function saveBenchmark(){saved.push(snapshot());saved=saved.slice(-20);setStore('metalab-benchmarks-v1',saved);const library=$('lab-library');if(library){library.replaceChildren();savedPanel(library);}}
function savedPanel(root){
 const box=el('details');box.append(el('summary','Saved benchmarks ('+saved.length+')'));if(lab.a.name&&lab.d.name&&lab.move)box.append(btn('Save current matchup',saveBenchmark));
 saved.forEach((s,i)=>{const row=el('div',undefined,'lab-saved');row.append(el('span',s.title||'Saved matchup'),btn('Load',()=>{lab.a=copy(s.a);lab.d=copy(s.d);lab.battle=copy(s.battle);lab.move=s.move;lab.goal=s.goal||'survive';clearResults();renderDamageLab();}),btn('Delete',()=>{saved.splice(i,1);setStore('metalab-benchmarks-v1',saved);const library=$('lab-library');if(library){library.replaceChildren();savedPanel(library);}clearResults();renderResults();}));box.append(row);});root.append(box);
}
function evaluateBenchmark(s,q){
 const incoming=s.d?.name===q.name&&s.goal==='survive';
 const outgoing=s.a?.name===q.name&&['ko','speed','underspeed'].includes(s.goal);
 if(!incoming&&!outgoing)return null;
 const r=incoming?damage(s.a,q,s.move,s.battle):damage(q,s.d,s.move,s.battle);
 return {r,pass:r.ok&&(incoming?r.max<r.hp:benchmarkPass(s.goal,r,s.battle))};
}
function multiBenchmarks(root){
 const q=lab.d,matches=saved.filter(s=>s.move&&((s.d?.name===q.name&&s.goal==='survive')||(s.a?.name===q.name&&['ko','speed','underspeed'].includes(s.goal))));
 root.append(el('p','Save survival, KO or Speed goals for the same Pokémon. The current defender is the Pokémon whose build is evaluated against all saved objectives.'));
 if(!matches.length){root.append(el('p','Save Optimize matchups for '+displayName(q.name)+' first.'));return;}
 for(const s of matches){const v=evaluateBenchmark(s,q);root.append(el('div',v.r.ok?(v.pass?'PASS · ':'FAIL · ')+v.r.summary:'Unavailable · '+v.r.error,'lab-saved'));}
 root.append(btn('Find a shared role-based spread',()=>{
  const choices=[q,...ROLE_SPREADS.map(r=>({...q,role:r.role,sp:r.points.join(' / ')}))],natures=[q.nature||'Hardy'];
  let best=null,checked=0;for(const base of choices)for(const nature of natures){const p={...base,nature};checked++;const values=matches.map(s=>evaluateBenchmark(s,p));if(values.every(v=>v?.pass)){best={q:p,summary:'All '+matches.length+' saved objectives pass within the searched role-template candidates. Nature and held item fixed.'};break;}if(best)break;}
  lab.solution=best||{error:'No shared spread found in '+checked+' role-template candidates. This is not an exhaustive search.'};renderResults();
 },'primary'));
 solutionPanel(root,lab.solution,'d');
 root.append(el('small','Shared search tests role templates, not all legal Stat Point combinations; nature and item remain fixed.'));
}
function computeMatrix(){const members=current().team.filter(p=>p.name),opponents=groupRankings(chosen().rows,20);const grid=[];
  for(const p of members){const row={name:p.name,values:[]};for(const opp of opponents){const d=calcBuild(opp.name,'physicalwall');let best=null;for(const m of bestMoves(p)){const r=damage({...p,hp:100},d,m,lab.battle);if(r.ok&&(!best||r.min/r.full>best.min/best.full))best=r;}row.values.push(best?{label:pct(best.min,best.full)+'–'+pct(best.max,best.full),ko:best.min>=best.hp}:null);}grid.push(row);}lab.matrix={opponents,grid};}
function teamMatrix(root){
 root.append(el('p','Your six saved builds versus up to 20 ranked species. Opponents are generic role templates with historical move choices where available; not observed M-D complete sets.'));
 if(lab.teamMode==='matrix'){
 if(lab.matrix){const table=el('table'),head=el('tr');head.append(el('th','Your team'));for(const r of lab.matrix.opponents)head.append(el('th',displayName(r.name)));table.append(head);for(const r of lab.matrix.grid){const tr=el('tr');tr.append(el('th',displayName(r.name)));for(const v of r.values)tr.append(el('td',v?.label||'—',v?.ko?'lab-ko':''));table.append(tr);}root.append(scrollTable(table));}return;}
 root.append(el('h3','Two attackers vs one target'),el('p','Independent attacks against the same starting target. Combined raw range does not simulate turn order, item consumption, stat drops, healing or redirection.'));
 
 const a=damage(lab.a,lab.d,lab.move,lab.battle),b=damage(lab.second,lab.d,lab.move2,lab.battle);
 if(a.ok&&b.ok)root.append(el('div',a.min+b.min+'–'+(a.max+b.max)+' HP combined · '+pct(a.min+b.min,a.full)+'–'+pct(a.max+b.max,a.full),'lab-big'));else root.append(el('p',[a,b].filter(r=>!r.ok).map(r=>r.error).join(' · ')));
}
function renderResults(){
 if(lab){chosenMove(lab.a,'move');chosenMove(lab.second,'move2');if(lab.calculated&&!calculationReady())clearResults();}
 const root=$('lab-results');if(!root||!lab)return;root.replaceChildren();
 const calculate=$('lab-calculate');if(calculate)calculate.disabled=!calculationReady();const library=$('lab-library');if(library){library.replaceChildren();savedPanel(library);}
 if(!lab.calculated){root.hidden=true;return;}root.hidden=false;
 const head=el('div',undefined,'lab-result-head');head.append(el('h2','Results'),btn('Clear results',()=>{clearResults();renderResults();}));root.append(head);
 if(lab.mode==='quick'){
  const tabs=el('div',undefined,'lab-menu');
  for(const [k,label] of [['main','Selected attack'],['moves','Four moves'],['reverse','Incoming'],['speed','Speed']]){const b=btn(label,()=>{lab.resultTab=k;renderResults();});b.setAttribute('aria-pressed',String(lab.resultTab===k));tabs.append(b);}root.append(tabs);
  if(lab.resultTab==='main'){const r=renderDamageRow(root,lab.a,lab.d,lab.move);if(r.ok){compareSpeed(root,r);root.append(btn('Optimize defender to survive',()=>{lab.goal='survive';switchTool('optimize');}),btn('Optimize attacker to KO',()=>{lab.goal='ko';switchTool('optimize');}));}}
  if(lab.resultTab==='moves')compactComparison(root,bestMoves(lab.a).map(n=>[n,damage(lab.a,lab.d,n,lab.battle)]));
  if(lab.resultTab==='reverse')compactComparison(root,bestMoves(lab.d).map(n=>[n,damage(lab.d,lab.a,n,lab.battle,true)]));
  if(lab.resultTab==='speed'){const r=damage(lab.a,lab.d,lab.move,lab.battle);if(r.ok)compareSpeed(root,r);else root.append(el('p',r.error));}
 }
 if(lab.mode==='compare')comparison(root);
 if(lab.mode==='optimize')optimize(root);
 if(lab.mode==='team')teamMatrix(root);
}
function switchTool(mode,calculate=false){
 lab.mode=mode;clearResults();showView(mode==='optimize'?'optimizer':'damage',true);if(calculate)calculateNow();
}
function renderDamageLab(reset=false,tool='damage'){
 const root=$('damageLab');if(!root)return;
 if(reset||!lab||lab.battle.format!==state.format){lab=fresh();if(tool==='optimizer')lab.mode='optimize';}
 for(const p of [lab.a,lab.d,lab.second])sanitizeCalcMoves(p);
 root.replaceChildren();
 const optimizing=lab.mode==='optimize';const toolbar=el('div',undefined,'lab-welcome');const title=el('div');title.append(el('strong',optimizing?'Choose your goal':'Choose a matchup'),el('small',optimizing?'Find the changes needed for a battle objective.':'Calculate once, then compare item, nature and other changes live.'));toolbar.append(title,btn('Reset',()=>renderDamageLab(true,optimizing?'optimizer':'damage'),'lab-reset'));root.append(toolbar);
 try{engine();}catch(e){root.append(el('p',e.message,'notice'));return;}
 const menu=el('div',undefined,'lab-menu');for(const [k,v] of Object.entries(modes)){const b=btn(v,()=>{lab.mode=k;clearResults();renderDamageLab();});b.setAttribute('aria-pressed',String(lab.mode===k));menu.append(b);}if(!optimizing)root.append(menu);
 if(lab.mode==='compare')root.append(selectControl('Compare',[['moves','Four moves / reverse'],['items','Held items'],['natures','Natures'],['mega','Regular vs Mega'],['speed','Speed']],lab.comparison,v=>{lab.comparison=v;updateOutput();}));
 if(lab.mode==='optimize')root.append(selectControl('Goal',[['survive','Survive the incoming move'],['ko','Guarantee raw damage KO'],['speed','Move first (Speed)'],['underspeed','Move last (Speed)'],['item','Reduce incoming damage with an item'],['multi','Check several saved benchmarks']],lab.goal,v=>{lab.goal=v;clearResults();renderDamageLab();}));
 if(lab.mode==='team')root.append(selectControl('Team tool',[['matrix','My team vs Top 20'],['pair','Two attackers vs one target']],lab.teamMode,v=>{lab.teamMode=v;clearResults();renderDamageLab();}));
 const matrixOnly=lab.mode==='team'&&lab.teamMode==='matrix';
 if(!matrixOnly){
  const pair=el('div',undefined,'lab-pair');if(optimizing&&['survive','item','multi'].includes(lab.goal))pair.append(combatant('d','1 · Your Pokémon (defender)'),combatant('a','2 · Opponent (attacker)'));else pair.append(combatant('a',optimizing?'1 · Your Pokémon (attacker)':'1 · Attacker'),combatant('d',optimizing?'2 · Opponent (defender)':'2 · Defender'));if(lab.mode==='team')pair.append(combatant('second','Second attacker'));root.append(pair);
  const attack=el('section',undefined,'lab-attack-select');attack.append(el('h3','3 · Choose attack'),moveControl(lab.a,'move','Attack to calculate'));if(lab.mode==='team')attack.append(moveControl(lab.second,'move2','Second attacker move'));root.append(attack);
 }else root.append(el('p','Use your saved team builds to compare damage against the ranked Pokémon.'));
 const field=el('details',undefined,'lab-field-panel');field.append(el('summary','Optional · Battle conditions'));
 const g=el('div',undefined,'lab-grid'),b=lab.battle;
 g.append(selectControl('Weather',[['','None'],['Sun','Sun'],['Rain','Rain'],['Sand','Sand'],['Snow','Snow']],b.weather,v=>{b.weather=v;updateOutput();}),selectControl('Terrain',[['','None'],['Grassy','Grassy'],['Electric','Electric'],['Psychic','Psychic'],['Misty','Misty']],b.terrain,v=>{b.terrain=v;updateOutput();}));
 for(const [k,label] of [['reflect','Defender Reflect'],['screen','Defender Light Screen'],['veil','Defender Aurora Veil'],['friend','Defender Friend Guard'],['help','Attacker Helping Hand'],['crit','Critical hit'],['gravity','Gravity'],['tailA','Attacker Tailwind'],['tailB','Defender Tailwind'],['trick','Trick Room (Speed only)'],['singleTarget','Only one spread target']])g.append(checkControl(label,b[k],v=>{b[k]=v;updateOutput();}));
 field.append(g,el('small','Intimidate and other automatic entry abilities are handled by the engine; avoid entering the same stat drop twice.'));root.append(field);
 const go=btn(lab.mode==='optimize'?'🎯 Find benchmark':matrixOnly?'⚡ Calculate team matchups':'⚡ Calculate damage',calculateNow,'primary lab-calculate');go.id='lab-calculate';go.disabled=!calculationReady();root.append(go);
 const res=el('section');res.id='lab-results';res.hidden=true;root.append(res);const library=el('section',undefined,'lab-library');library.id='lab-library';savedPanel(library);if(optimizing)root.append(library);renderResults();
}
function applyTeamChange(i,patch,reason){
 const p=current().team[i];if(!p?.name)return;
 const next=copy(p);
 if(patch.item!==undefined){if(patch.item&&current().team.some((q,j)=>i!==j&&id(q.item)===id(patch.item))){$('teamTip').textContent='That item is already used by another teammate.';return;}if(!changeHeldItem(next,patch.item))return;}
 if(patch.sp!==undefined){const points=parseSP(patch.sp);if(!validSP(points))return;next.sp=patch.sp;}
 if(patch.nature!==undefined){if(patch.nature&&!natureName(patch.nature))return;next.nature=patch.nature;}
 if(patch.role!==undefined)next.role=patch.role;
 next.threatDamage='';undo={format:state.format,index:i,old:copy(p),applied:JSON.stringify(next)};current().team[i]=next;slot=i;save();showView('building');openBuildEditor(i,4);$('teamTip').textContent=reason+' applied to '+displayName(next.name)+'.';
}
function inferArchetype(team){
 const active=team.filter(p=>p.name),hasMove=n=>active.some(p=>MOVE_FIELDS.some(k=>id(p[k])===id(n))),hasAbility=n=>active.some(p=>p.ability===n||megaAbilities(p.name).includes(n));
 if(hasMove('Trick Room'))return 'trickroom';
 if(hasAbility('Drizzle')||hasMove('Rain Dance'))return 'rain';
 if(hasAbility('Drought')||hasMove('Sunny Day'))return 'sun';
 if(hasAbility('Sand Stream')||hasMove('Sandstorm'))return 'sand';
 if(hasAbility('Snow Warning')||hasMove('Snowscape'))return 'snow';
 if(['Grassy Surge','Psychic Surge','Electric Surge','Misty Surge'].some(hasAbility))return 'terrain';
 return active.length>=3?'balance':'';
}
function inferRole(p,teamStyle){
 if(p.role)return p.role;const ms=MOVE_FIELDS.map(k=>moveInfo(p[k])).filter(Boolean);
 if(ms.some(m=>m.name==='Trick Room'))return 'trickroomsupport';
 if(ms.some(m=>['Follow Me','Rage Powder'].includes(m.name)))return 'redirect';
 if(ms.some(m=>['Tailwind','Icy Wind','Electroweb'].includes(m.name)))return 'fastsupport';
 if(ms.some(m=>['Parting Shot','U-turn','Volt Switch'].includes(m.name))&&ms.some(m=>m.category==='status'))return 'pivot';
 const b=baseStats(p.name);if(!b)return '';
 const physical=ms.filter(m=>m.category==='physical').length,special=ms.filter(m=>m.category==='special').length;
 const phys=physical!==special?physical>special:b[1]>=b[3];return teamStyle==='trickroom'?(phys?'trickroomphysical':'trickroomspecial'):(phys?'physical':'special');
}
function renderCoachTips(){
 for(const root of [$('coachTips'),$('builderCoachTips')]){
  if(!root)continue;root.replaceChildren();
  const head=el('div',undefined,'tip-head');head.append(el('strong','✦ Coach tips · rules preview'),checkControl('Show tips',coachEnabled,v=>{coachEnabled=v;setStore('metalab-coach-tips',v);renderCoachTips();}));root.append(head);
  if(undo?.format===state.format&&JSON.stringify(current().team[undo.index])===undo.applied)root.append(btn('Undo last applied tip',()=>{current().team[undo.index]=undo.old;slot=undo.index;undo=null;save();renderTeam();renderCoachTips();}));
  if(!coachEnabled)continue;
  const team=current().team,style=current().archetype||inferArchetype(team);if(style)root.append(el('small',(current().archetype?'Selected archetype: ':'Detected possible archetype: ')+(TEAM_STYLES[style]||style)));
  const tips=[];
  team.forEach((p,i)=>{
   if(!p.name)return;const role=inferRole(p,style),spread=ROLE_SPREADS.find(x=>x.role===role),points=parseSP(p.sp||'');
   if(spread&&(!validSP(points)||points.reduce((a,b)=>a+b,0)===0))tips.push({i,title:'Start with '+spread.label,reason:spread.why+' · '+spreadSummary(spread.points),patch:{sp:spread.points.join(' / '),role}});
   const item=recommendItems({...p,role},team.filter((_,j)=>i!==j),style,state.format).find(r=>!r.taken&&(!exactForm(p.name)?.stone||r.item===exactForm(p.name).stone));
   if(!p.item&&item)tips.push({i,title:'Consider '+item.item,reason:item.reason,patch:{item:item.item,role}});
   if(p.role&&p.threatType){const r=recommendItems(p,team,style,state.format).find(r=>!r.taken&&r.item!==p.item&&r.score>=120);if(r)tips.push({i,title:'Prepare for '+p.threatType,reason:r.reason+(r.benchmark?' '+r.benchmark:''),patch:{item:r.item}});}
  });
  const selected=root.id==='builderCoachTips'?tips.filter(t=>t.i===slot).slice(0,2):tips.slice(0,6);
  if(!selected.length){root.append(el('small','No additional simple tips for this selection. The full AI Coach is not live.'));continue;}
  for(const tip of selected){const p=team[tip.i],row=el('div',undefined,'coach-tip'),body=el('div');body.append(el('strong',displayName(p.name)+' · '+tip.title),el('small',tip.reason));row.append(pokemonSprite(p.name,'','team'),body,btn('Take me there · apply',()=>applyTeamChange(tip.i,tip.patch,tip.title),'primary'));root.append(row);}
  root.append(el('small','Optional heuristic suggestions, not AI or optimized guarantees. Nothing changes until you click Apply; undo is available until the build changes.'));
 }
}

/* Optional v0.5 experiment. Builds and results are local copies; no team edit,
   simulation, AI advice, or claim of observed opponent spreads. */
function renderBenchmarkBeta(root,i){
 const panel=el('details',undefined,'benchmark-beta');
 panel.append(el('summary','Competitive Benchmarks (Beta)'));
 const content=el('div',undefined,'benchmark-beta-content');panel.append(content);root.append(panel);
 let ready=false;
 panel.addEventListener('toggle',()=>{
  if(!panel.open||ready)return;ready=true;
  const original=current().team[i],format=state.format,signature=JSON.stringify(original);
  content.append(el('p','Compare this saved build against one clearly labelled opponent scenario. Nothing changes in your team.'));
  const points=parseSP(original.sp||'');
  if(!original.sp?.trim()||!validSP(points)||!natureName(original.nature)||!abilityOptions(original.name).includes(original.ability)||!itemMatchesForm(original)||!bestMoves(original).length){
   content.append(el('p','Choose your nature, ability, item/form, valid Stat Points and at least one damaging move first.','notice'));return;
  }
  const your=fromTeam(i),output=el('div',undefined,'benchmark-beta-results');
  const opponent=el('select');opponent.setAttribute('aria-label','Benchmark opponent');
  const option=(parent,value,label)=>{const o=el('option',label);o.value=value;parent.append(o);};
  option(opponent,'','Choose opponent…');
  const listed=new Set();
  const top=el('optgroup');top.label='Current selection: '+(chosen().watchlist?'watchlist':'ranked sample');
  for(const g of groupRankings(chosen().rows,20))for(const r of g.variants){
   const f=exactForm(r.name);if(!f||listed.has(f.name))continue;listed.add(f.name);option(top,f.name,displayName(f.name));
  }
  if(top.children.length)opponent.append(top);
  const rest=el('optgroup');rest.label='Other eligible forms';
  for(const f of FORM_GROUPS.flat().slice().sort((a,b)=>displayName(a.name).localeCompare(displayName(b.name)))){
   if(listed.has(f.name))continue;listed.add(f.name);option(rest,f.name,displayName(f.name));
  }
  opponent.append(rest);
  const role=el('select');role.setAttribute('aria-label','Benchmark opponent spread');
  for(const r of ROLE_SPREADS.filter(r=>['physical','special','bulkyphysical','bulkyspecial','physicalwall','specialwall'].includes(r.id)))option(role,r.id,r.label);
  role.value='special';
  const attack=el('select');attack.setAttribute('aria-label','Benchmark your attack');
  for(const move of bestMoves(your))option(attack,move,move);
  const incoming=el('select');incoming.setAttribute('aria-label','Benchmark opponent attack');
  const wrap=(label,control)=>{const l=el('label',label,'lab-field');l.append(control);return l;};
  const form=el('div',undefined,'lab-grid');form.append(wrap('Opponent',opponent),wrap('Estimated opponent spread',role),wrap('Your selected attack',attack),wrap('Opponent attack (scenario)',incoming));
  const assumption=el('p',undefined,'muted');
  let enemy=null;
  const isCurrent=()=>state.format===format&&JSON.stringify(current().team[i])===signature;
  const compare=btn('Compare matchup',()=>{
   output.replaceChildren();
   if(!isCurrent()){output.append(el('p','Your saved build changed. Reopen this benchmark.','notice'));return;}
   if(!enemy||!incoming.value||!attack.value)return;
   const field={...fresh().battle,format};
   const outgoing=damage(your,enemy,attack.value,field),received=damage(enemy,your,incoming.value,field);
   const tile=(title,r,n)=>{const card=el('div',undefined,'benchmark-beta-tile');card.append(el('h4',title),el('small',n),el('strong',r.ok?r.min+'–'+r.max+' HP ('+pct(r.min,r.full)+'–'+pct(r.max,r.full)+')':r.error));return card;};
   const grid=el('div',undefined,'benchmark-beta-grid');
   grid.append(tile('Outgoing damage',outgoing,attack.value),tile('Incoming damage',received,incoming.value));
   const speed=el('div',undefined,'benchmark-beta-tile');speed.append(el('h4','Speed'),el('strong',outgoing.ok?outgoing.speedA+' vs '+outgoing.speedD:'Unavailable'),el('small',outgoing.ok?(outgoing.speedA===outgoing.speedD?'Speed tie':outgoing.speedA>outgoing.speedD?'Your Pokémon is faster':'Opponent is faster')+' at equal priority, neutral field.':'Check the selected inputs.'));grid.append(speed);output.append(grid);
   if(received.ok)output.append(el('p',received.max<received.hp?'Survives every raw damage roll in this scenario.':received.min>=received.hp?'Raw damage always reaches current HP in this scenario.':'Survival depends on the raw damage roll.'));
   output.append(el('small','Full HP, no boosts, no weather or terrain, no extra modifiers, doubles spread damage when applicable. Selected Mega forms are active. Raw damage does not simulate a turn, accuracy, redirection or survival effects.'));
   function open(goal){
    if(!isCurrent()){output.append(el('p','Your saved build changed. Reopen this benchmark.','notice'));return;}
    const next=fresh(),defensive=goal==='survive';
    next.a=copy(defensive?enemy:your);next.d=copy(defensive?your:enemy);next.move=defensive?incoming.value:attack.value;
    if(goal){next.mode='optimize';next.goal=goal;}
    lab=next;showView(goal?'optimizer':'damage',true);
   }
   const actions=el('div',undefined,'toolbar');
   if(outgoing.ok)actions.append(btn('Open damage calculator',()=>open('')),btn('Optimize outgoing damage',()=>open('ko')));
   if(received.ok)actions.append(btn('Optimize survival',()=>open('survive')));
   output.append(actions,btn('View Team Check',()=>showView('coach')));
  },'primary');
  function configure(){
   output.replaceChildren();incoming.replaceChildren();option(incoming,'','Choose opponent attack…');
   enemy=opponent.value?calcBuild(opponent.value,role.value):null;
   if(enemy){
    enemy.buildOrigin='Benchmark opponent: estimated role template, not an observed competitive set.';
    for(const move of legalCalcMoves(enemy,true))option(incoming,move,move);
    const ability=exactForm(enemy.name)?.stone?megaAbilities(enemy.name)[0]:enemy.ability;
    assumption.textContent='Hypothetical opponent · '+(enemy.nature||'Neutral')+' · '+(ability||'Unspecified ability')+' · '+(enemy.item||'No item')+' · SP '+enemy.sp+'. Edit additional assumptions in the calculator.';
   }else assumption.textContent='Select an opponent to see the assumed build.';
   compare.disabled=true;
  }
  opponent.onchange=()=>{
   const base=baseStats(opponent.value);
   if(base)role.value=base[1]>=base[3]?'physical':'special';
   configure();
  };
  role.onchange=configure;
  incoming.onchange=attack.onchange=()=>{output.replaceChildren();compare.disabled=!enemy||!incoming.value||!attack.value;};
  content.append(form,assumption,compare,output);configure();
 });
}
window.renderBenchmarkBeta=renderBenchmarkBeta;

window.renderDamageLab=renderDamageLab;window.renderCoachTips=renderCoachTips;
})();
