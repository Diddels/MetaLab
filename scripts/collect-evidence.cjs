'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {audit,share}=require('./shared-evidence.cjs');
const {loadCatalogue}=require('./evidence-catalogue.cjs');
const {eventMetadata,normalizeStandings,normalizeLadder,benchmarkIndex,KICKOFF,reviewedEvents}=require('./competitive-evidence.cjs');
const LIMIT='https://play.limitlesstcg.com/api',META='https://metaroll.app/api/v1';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function fetchJSON(url,request=fetch){
 const endpoint=new URL(url);
 const r=await request(url,{headers:{Accept:'application/json','User-Agent':'MetaLab competitive evidence QA/0.4'},signal:AbortSignal.timeout(25000)});
 const s=await r.text();if(s.length>20_000_000)throw Error('Response exceeds limit');
 if(!r.ok){
  // The documented endpoint is correct; retain the provider's error reason
  // instead of losing it behind a generic HTTP 400. Never log raw HTML,
  // request headers or complete response payloads.
  let detail='';
  try{const x=JSON.parse(s);const v=x?.message??x?.error?.message??x?.error;
   if(typeof v==='string')detail=v.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,240);
  }catch{if(s.length<=240&&!/[<>]/.test(s))detail=s.replace(/[\x00-\x1f\x7f]/g,' ').trim();}
  const error=new Error('HTTP '+r.status+' from '+endpoint.hostname+endpoint.pathname+(detail?' — '+detail:''));
  error.httpStatus=r.status;error.endpoint=endpoint.pathname;
  throw error;
 }
 return JSON.parse(s);
}
async function collect({fetcher=fetchJSON,catalogue=loadCatalogue(),now=Date.now(),discover=false}={}){
 const ids=new Set(Object.keys(reviewedEvents)),verifiedFormats=new Set(),errors=[],events=[];
 if(discover){
  try{
   const games=await fetcher(LIMIT+'/games');
   for(const g of games){
    if(!['vgc','champions','pokemonchampions'].includes(String(g.id).toLowerCase().replace(/[^a-z0-9]/g,'')))continue;
    for(const [id,name] of Object.entries(g.formats||{})){
     if(!/regulation(?: set)?\s*m-d|reg\s*m-d|^m-d$/i.test(name))continue;
     verifiedFormats.add(String(g.id)+':'+id);
     // Bounded discovery: not an assertion that all M-D events are indexed.
     for(let page=1;page<=2;page++){
      const rows=await fetcher(LIMIT+'/tournaments?'+new URLSearchParams({game:g.id,format:id,limit:'20',page:String(page)}));
      if(!Array.isArray(rows))throw Error('Unexpected tournament listing');
      for(const row of rows)if(typeof row.id==='string'&&Date.parse(row.date)>=Date.parse('2026-12-02T02:00:00Z')&&Date.parse(row.date)<now)ids.add(row.id);
      if(rows.length<20)break;
      await pause(500);
     }
    }
   }
  }catch(e){errors.push({source:'Limitless discovery',error:e.message});}
 }
 for(const id of ids){
  let stage='details';
  try{
   const details=await fetcher(LIMIT+'/tournaments/'+encodeURIComponent(id)+'/details');
   if(details.id!==id)throw Error('Mismatched event identity');
   stage='event validation';
   const event=eventMetadata(details,now,verifiedFormats);
   stage='standings';
   const standings=await fetcher(LIMIT+'/tournaments/'+encodeURIComponent(id)+'/standings');
   stage='standings validation';
   const result=normalizeStandings(event,standings,catalogue);
   // API shape diagnostics only; never dump raw player responses into logs.
   const example=standings.find(p=>p.decklist!=null)?.decklist;
   console.log('Limitless event',id,JSON.stringify(result.coverage),'completion',result.completion,'decklist shape',Array.isArray(example)?'array':typeof example,example&&typeof example==='object'&&!Array.isArray(example)?Object.keys(example).join(','):'');
   events.push(result);
  }catch(e){errors.push({source:'Limitless',id,stage,httpStatus:e.httpStatus??null,error:e.message});}
  if(discover)await pause(500);
 }
 let ladder=null;
 try{ladder=normalizeLadder(await fetcher(META+'/all.json'),catalogue,now);}
 catch(e){errors.push({source:'MetaRoll',error:e.message});}
 const readiness={ladder:ladder?'available':'unavailable',kickoff:events.some(e=>e.id===KICKOFF&&e.coverage.validatedSets>0)?'available':'unavailable',finalReferenceTeams:events.reduce((n,e)=>n+e.referenceEntrants.length,0)};
 const result={schemaVersion:1,regulation:'M-D',format:'Doubles',retrievedAt:new Date(now).toISOString(),readiness,
  events,ladder,benchmarkIndex:benchmarkIndex(events,ladder),errors,policy:{referenceLimit:20,referenceRule:'Final tournament top 20; no lower-place replacement for missing sheets',populationMixing:false,
  estimatedSpreads:false,ladderAttribution:'MetaRoll — https://metaroll.app',publication:'QA artifact, not wired to public website'}};
 console.log('Evidence report',JSON.stringify({events:events.map(e=>({id:e.id,coverage:e.coverage,top20:e.top20.length,references:e.referenceEntrants.length})),ladder:ladder?.coverage??null,readiness,errors}));
 return result;
}
async function main(){
 const args=process.argv.slice(2),out=args.find(x=>x.startsWith('--out='))?.slice(6)||'evidence-qa';
 const catalogue=loadCatalogue();
 const data=await collect({catalogue,discover:args.includes('--discover')});
 const report=audit(data,catalogue),shared=share(data);
 console.log('Validation audit',JSON.stringify(report));
 console.log('Shared evidence digest',shared.contentDigest);
 await fs.mkdir(out,{recursive:true});
 // Snapshot by timestamp instead of overwriting prior observations. No public deploy.
 const stamp=data.retrievedAt.replace(/[:.]/g,'-');
 // The public repository's QA artifacts need only source-row references, not player IDs.
 await fs.writeFile(path.join(out,stamp+'-shared.json'),JSON.stringify(shared,null,2)+'\n',{flag:'wx'});
 await fs.writeFile(path.join(out,stamp+'-audit.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 // The objective is validated final tournament evidence, not one specific event.
 if(!data.readiness.finalReferenceTeams||!data.ladder)process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={collect,fetchJSON};
