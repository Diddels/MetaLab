/* Editorial tournament summaries. Public event facts and source links only.
   This is not a live feed, a copy of the standings, or a team-sheet database. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MetaLabTournamentSpotlight=api;})(typeof globalThis==='object'?globalThis:this,()=>{
'use strict';
const reviewedAt='2026-12-06';
const sourcePages={
 '6b101d30ada8eea1c94d7699':{zone:'https://www.pokemon-zone.com/champions/tournaments/metavgc-arena-6-reg-m-d-10/',base:'https://pokebase.app/pokemon-champions/tournaments/6b14a5bc3460bf6cd66ebe06'},
 '6b0a89e0e0b5cca158bbf696':{zone:'https://www.pokemon-zone.com/champions/tournaments/friday-fight-night-84-50-prize-team-report-m-d/',base:'https://pokebase.app/pokemon-champions/tournaments/6b13c4bd3460bf6cd6613007'}
};
const events=[
 {id:'6b101d30ada8eea1c94d7699',title:'MetaVGC Arena #6',providerTitle:'metavgcarena6regmd10',date:'2026-12-05T16:00:00Z',players:114,winner:'Gabeeel',record:'9–2',structure:'Best-of-one Swiss; best-of-three top 16',completionPage:1,usage:[['Rillaboom',68],['Heatran',58],['Whimsicott',33]]},
 {id:'6b0a89e0e0b5cca158bbf696',title:'Friday Fight Night #84',providerTitle:'fridayfightnight8450prizeteamreportmd',date:'2026-12-04T23:00:00Z',players:176,winner:'trashstarqueen',record:'11–2',structure:'Best-of-three Swiss and top cut',completionPage:1,usage:[['Rillaboom',115],['Heatran',86],['Sneasler',69]]},
 {id:'6aff0e979c256f7bbd23ff05',title:'Sitrus-Series #85',providerTitle:'sitrusserieschampionsmd85',date:'2026-12-02T23:00:00Z',players:150,winner:'YamhVGC',record:null,structure:'Best-of-three Swiss and top cut',completionPage:2,usage:[]},
 {id:'6ad7442e8a8383117e3efee1',title:'London Corviknights #24',providerTitle:'londoncorviknightsvgcweeklytour24regmd',date:'2026-12-03T18:30:00Z',players:38,winner:'Jackson C',record:null,structure:'Best-of-three Swiss',completionPage:1,usage:[]},
 {id:'6b0b8345e0b5cca158bbfe37',title:'Covert Cloak Champions #1',providerTitle:'covertcloakchampions1',date:'2026-12-04T15:30:00Z',players:151,winner:'lorcylovesyou',record:null,structure:'Best-of-three Swiss and top cut',completionPage:1,usage:[]},
 {id:'6ac968ba115c12b73a5a00f5',title:'Crown Fight BO3 #93',providerTitle:'regmdcrownfightbo3tour93',date:'2026-12-04T17:35:00Z',players:77,winner:'FatherOf7',record:null,structure:null,completionPage:1,usage:[]},
 {id:'6ad8f1978a8383117e3f0c28',title:'Alpensee Tour #86',providerTitle:'alpenseetourregmd86',date:'2026-12-02T18:00:00Z',players:116,winner:'Magic_rana',record:null,structure:null,completionPage:2,usage:[]}
];
const url=(e,tab='details')=>'https://play.limitlesstcg.com/tournament/'+e.id+'/'+tab;
function featured(rows=events){
 const sorted=rows.slice().sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||b.players-a.players||a.id.localeCompare(b.id));
 return {latest:sorted.find(e=>e.players>=100)||sorted[0]||null,largest:sorted.slice().sort((a,b)=>b.players-a.players||Date.parse(b.date)-Date.parse(a.date))[0]||null,all:sorted};
}
let live=null,lastAttempt=-Infinity,inFlight=false,unavailable=false;
function displayEvents(summary){
 if(!summary)return events;
 const curated=new Map(events.map(e=>[e.id,e]));
 return summary.events.map(e=>{
  const old=curated.get(e.id),matches=old&&Date.parse(old.date)===Date.parse(e.date)&&old.players===e.players;
  return {id:e.id,title:matches?old.title:e.title,date:e.date,players:e.players,acceptedTeams:e.acceptedTeams,referenceTeams:e.referenceTeams,usage:e.usage.map(u=>[u.species,u.count]),denominator:e.acceptedTeams,winningTeam:e.winningTeam,winner:matches?old.winner:null,record:matches?old.record:null,structure:matches?old.structure:null,live:true};
 });
}
async function refresh(root,format,fetcher=globalThis.fetch,now=Date.now()){
 if(format!=='Doubles'||inFlight||now-lastAttempt<300000||!globalThis.MetaLabTournamentSummary)return;
 if(now<Date.parse('2026-12-06T23:00:00Z')||now>=Date.parse('2027-01-06T02:00:00Z'))return;
 lastAttempt=now;inFlight=true;
 try{
  const response=await fetcher('./tournament-summary.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(response.status===404||response.status===410||response.status===403){live=null;unavailable=false;return;}
  if(!response.ok)throw Error('Refresh unavailable');
  const next=await globalThis.MetaLabTournamentSummary.load(await response.json(),now);
  if(live&&Date.parse(next.retrievedAt)<Date.parse(live.retrievedAt))throw Error('Older summary');
  live=next;unavailable=false;
 }catch{unavailable=!!live;}
 finally{inFlight=false;if(!root.hidden)render(root,'Doubles');}
}
function render(root,format){
 root.hidden=format!=='Doubles';root.replaceChildren();if(root.hidden)return;
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;};
 const link=(e,tab,label)=>{const a=el('a',label);a.href=url(e,tab);a.target='_blank';a.rel='noopener noreferrer';return a;};
 const date=e=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Europe/Amsterdam'}).format(new Date(e.date));
 const active=Date.now()<Date.parse('2027-01-06T02:00:00Z')?live:null;
 const {latest,largest,all}=featured(displayEvents(active));
 root.append(el('div','COMPETITIVE SPOTLIGHT','eyebrow'),el('h2','Recent M-D tournaments'),el('small',(active?'Validated snapshot · '+active.retrievedAt+(unavailable?' · Refresh unavailable; last checked snapshot':''):'Curated reviewed events · as of '+reviewedAt)+' · 100+ players defines a large event here.'));
 if(!latest)return;
 function card(e,label){
  const box=el('div',null,'tournament-card');
  box.append(el('div',label,'eyebrow'),el('h3',e.title),el('p',date(e)+' · '+(e.players===null?e.acceptedTeams+' accepted teams':e.players+' players')+' · M-D Doubles'));
  if(e.winner||e.winningTeam){const result=el('div',null,'tournament-result');result.append(el('small',e.winner?'WINNER':'WINNING TEAM'));if(e.winner)result.append(el('strong',e.winner+(e.record?' · '+e.record:'')));if(e.winningTeam)result.append(el('small',e.winningTeam.join(' · ')));box.append(result);}
  if(e.structure)box.append(el('small',e.structure));
  if(e.usage.length){
   box.append(el('h4',e.live?'Most used in accepted teams':'Most registered Pokémon'));
   const denominator=e.denominator??e.players;
   for(const [name,count] of e.usage){const row=el('div',null,'tournament-usage-row'),bar=el('span',null,'tournament-usage-bar'),fill=el('i');fill.style.width=(100*count/denominator)+'%';bar.append(fill);row.append(el('span',name),bar,el('strong',(100*count/denominator).toFixed(1)+'%'));box.append(row);}
   box.append(el('small','Share of '+denominator+(e.live?' accepted teams (not all entrants)':' entrants in this event')+', not ladder usage.'));
  }
  const links=el('div',null,'tournament-links');links.append(link(e,'details','Event details'),link(e,'standings','Results'),link(e,'metagame','Metagame'));for(const [key,label] of [['zone','Pokémon Zone'],['base','PokéBase']]){const href=sourcePages[e.id]?.[key];if(href){const a=el('a',label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';links.append(a);}}box.append(links);return box;
 }
 root.append(card(latest,'LATEST REVIEWED LARGE EVENT'));
 const second=active?(all.find(e=>e.id!==latest.id&&e.players>=100)||all.find(e=>e.id!==latest.id)):largest;
 if(second&&second.id!==latest.id)root.append(card(second,active?'PREVIOUS REVIEWED LARGE EVENT':'LARGEST REVIEWED EVENT'));
 const more=el('details');more.append(el('summary','Browse reviewed tournament history ('+all.length+')'));
 for(const e of all){const row=el('div',null,'tournament-history-row');row.append(link(e,'details',e.title),el('small',date(e)+' · '+(e.players===null?e.acceptedTeams+' accepted teams':e.players+' players')));more.append(row);}root.append(more,el('small',active?'Source: validated Limitless evidence. Usage is measured only among accepted sheets.':'Sources: Limitless Play, Pokémon Zone and PokéBase. Curated snapshot; not a claim of exhaustive coverage. Team-sheet ingestion and publication are separately validated.'));
}
return {events,reviewedAt,featured,displayEvents,render,refresh};
});
