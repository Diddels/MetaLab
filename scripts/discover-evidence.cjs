'use strict';
// Bounded metadata-only discovery. Does not download teamlists or approve events.
const {fetchJSON}=require('./collect-evidence.cjs');
const {reviewedEvents,eventMetadata}=require('./competitive-evidence.cjs');
const BASE='https://play.limitlesstcg.com/api';
const START=Date.parse('2026-12-02T02:00:00Z'),END=Date.parse('2027-03-03T02:00:00Z');
const AUTO=Date.parse('2026-12-06T23:00:00Z');
const PAGE_SIZE=30,MAX_PAGES=3,MAX_DETAILS=20;
const knownGames=new Set(['vgc','champions','pokemonchampions']);
const key=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const idOK=s=>typeof s==='string'&&/^[a-f0-9]{24}$/.test(s);
const md=s=>/\b(?:reg(?:ulation)?\s*(?:set\s*)?)?m[-\s]?d\b/i.test(String(s??''));
const safe=s=>String(s??'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,160);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Research reports these as M-D; they are leads only, not verified overrides.
const researchLeads=['6aff0e979c256f7bbd23ff05','6ad7442e8a8383117e3efee1','6b0ae445ada8eea1c94d4ca6'];
async function discover({fetcher=fetchJSON,now=Date.now(),pause=wait,scheduled=false}={}){
 const result={schemaVersion:1,kind:'metalab-tournament-discovery',regulation:'M-D',retrievedAt:new Date(now).toISOString(),
  status:'complete',bounds:{pagesPerGame:MAX_PAGES,pageSize:PAGE_SIZE,detailRequests:MAX_DETAILS},candidates:[],errors:[],limited:false};
 if(now<START||now>=END||scheduled&&now<AUTO){result.status='outside-scheduled-window';return result;}
 const candidates=new Map(),formats=new Set();
 const offer=(id,reason,row=null)=>{
  if(!idOK(id))return;
  const old=candidates.get(id)||{id,reasons:[],row:null};
  if(!old.reasons.includes(reason))old.reasons.push(reason);
  if(row)old.row=row;
  candidates.set(id,old);
 };
 for(const id of researchLeads)offer(id,'research-lead');
 for(const id of Object.keys(reviewedEvents))offer(id,'existing-review');
 let stopped=false;
 async function get(url,stage){
  if(stopped)return null;
  try{await pause(500);return await fetcher(url);}
  catch(e){result.errors.push({stage,httpStatus:e.httpStatus??null});if(e.httpStatus===429)stopped=true;return null;}
 }
 const games=await get(BASE+'/games','games');
 if(!Array.isArray(games)){result.status='partial';if(games!==null)result.errors.push({stage:'games-schema'});}
 else{
  const supported=games.filter(g=>knownGames.has(key(g.id))&&typeof g.id==='string');
  if(!supported.length){result.errors.push({stage:'game-not-found'});}
  for(const g of supported.slice(0,3)){
   const ids=Object.entries(g.formats||{}).filter(([,label])=>md(label)).map(([id])=>id);
   for(const id of ids)formats.add(g.id+':'+id);
   // Scan the game without a format filter as organizers may choose the wrong one.
   // Listing metadata is just a lead; it cannot prove the organizer's rules.
   for(let page=1;page<=MAX_PAGES&&!stopped;page++){
    const rows=await get(BASE+'/tournaments?'+new URLSearchParams({game:g.id,limit:String(PAGE_SIZE),page:String(page)}),'listing');
    if(!Array.isArray(rows)){if(rows!==null)result.errors.push({stage:'listing-schema'});break;}
    if(rows.length>PAGE_SIZE){result.limited=true;}
    for(const row of rows.slice(0,PAGE_SIZE)){
     const date=Date.parse(row.date);
     if(!idOK(row.id)||row.game!==g.id||!Number.isFinite(date)||date<START||date>=END||date>now)continue;
     if(!ids.includes(row.format)&&!md(row.name))continue;
     offer(row.id,ids.includes(row.format)?'directory-format':'title-mentions-md',row);
    }
    if(rows.length<PAGE_SIZE)break;
    if(page===MAX_PAGES)result.limited=true;
   }
  }
  if(supported.length>3)result.limited=true;
 }
 // Only a bounded number of details. Prefer reviewed/research IDs, then latest.
 const ordered=[...candidates.values()].sort((a,b)=>Number(b.reasons.includes('existing-review'))-Number(a.reasons.includes('existing-review'))||
  Number(b.reasons.includes('research-lead'))-Number(a.reasons.includes('research-lead'))||
  (Date.parse(b.row?.date)||0)-(Date.parse(a.row?.date)||0)||a.id.localeCompare(b.id));
 for(const [index,c] of ordered.entries()){
  const entry={id:c.id,reasons:c.reasons,sourceURL:'https://play.limitlesstcg.com/tournament/'+c.id+'/details',
   status:'not-inspected',title:null,date:null,players:null,providerFormat:null,completion:null};
  if(index>=MAX_DETAILS||stopped){result.limited=true;result.candidates.push(entry);continue;}
  const d=await get(BASE+'/tournaments/'+c.id+'/details','details:'+c.id);
  if(!d){entry.status='details-unavailable';result.candidates.push(entry);continue;}
  if(d.id!==c.id||d.isPublic!==true){entry.status='identity-or-public-check-failed';result.candidates.push(entry);continue;}
  entry.title=safe(d.name);entry.date=Number.isFinite(Date.parse(d.date))?new Date(d.date).toISOString():null;
  entry.players=Number.isInteger(d.players)&&d.players>=0?d.players:null;
  entry.providerFormat=safe(d.format);entry.completion=d.finished===true||['finished','completed'].includes(key(d.status))?'provider-final':'not-confirmed';
  try{
   const e=eventMetadata(d,now,formats);
   entry.completion=e.final?'reviewed-or-provider-final':'not-confirmed';
   entry.status=reviewedEvents[c.id]?(e.final?'existing-reviewed-final':'existing-provisional'):'candidate-needs-review';
  }catch(e){entry.status='needs-review';entry.reason=safe(e.message);}
  result.candidates.push(entry);
 }
 if(result.errors.length||stopped)result.status='partial';
 return result;
}
if(require.main===module)discover({scheduled:process.argv.includes('--scheduled')}).then(r=>{
 console.log('Tournament discovery',JSON.stringify(r));
 if(r.status==='partial')console.warn('Discovery incomplete; previous reviewed events are unchanged.');
}).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={discover};
