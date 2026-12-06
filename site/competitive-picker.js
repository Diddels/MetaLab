/* Shared browser picker, opened only by explicit user action. */
(()=>{
'use strict';
let builds=[],manualOverride=false,feedDigest='',feedTimestamp='',generation=0;
const api=()=>({exactForm,preMegaName,availableItems,itemForms,abilityOptions,natureName,learnableMoves,moveInfo});
function option(select,value,label){const o=el('option',label);o.value=value;select.append(o);}
function field(root,label,control){const l=el('label',label,'lab-field');control.setAttribute('aria-label',label);l.append(control);root.append(l);}
function open(name,apply){
 if(state.format!=='Doubles')return;
 const initialFormat=state.format;
 if(!manualOverride&&Date.now()>=Date.parse('2027-01-06T02:00:00Z')){builds=[];feedDigest='';feedTimestamp='';}
 const dialog=document.createElement('dialog');dialog.className='competitive-dialog';dialog.setAttribute('aria-label','Competitive builds');
 const root=el('div');dialog.append(root);document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 root.append(el('h2','Competitive builds'),el('p','M-D tournament sheets · validated evidence, not guaranteed optimal builds.'),btn('Close',()=>dialog.close()));
 const live=el('p',manualOverride?'Using your local evidence files.':feedTimestamp?'Last validated feed: '+feedTimestamp:'Checking for a validated competitive feed…','notice');root.append(live);
 const importBox=el('details');importBox.open=!builds.length;importBox.append(el('summary','Load validated evidence files'));
 const info=el('p','Optional local fallback: download competitive-evidence-qa from the latest successful evidence QA run, extract the ZIP, then choose its matching shared and validation JSON files. Files stay in this browser session and override the automatic feed until reload.');
 const link=el('a','Open evidence QA runs');link.href='https://github.com/Diddels/MetaLab/actions/workflows/evidence-check.yml';link.target='_blank';link.rel='noopener noreferrer';
 const files=el('input');files.type='file';files.accept='.json,application/json';files.multiple=true;files.setAttribute('aria-label','Evidence JSON files');
 const status=el('p',builds.length?'Evidence loaded for this session.':'No evidence loaded.','notice');
 const area=el('div');importBox.append(info,link,files,btn('Import evidence',async()=>{
  const request=++generation;
  try{
   if(files.files.length!==2||Array.from(files.files).some(f=>f.size>20_000_000))throw Error('Choose exactly two JSON files, each under 20 MB.');
   const parsed=await Promise.all(Array.from(files.files,f=>f.text().then(JSON.parse)));
   const shared=parsed.find(p=>p.kind==='metalab-competitive-evidence'),validation=parsed.find(p=>p.kind==='metalab-evidence-validation');
   if(!shared||!validation)throw Error('Choose the matching shared and validation JSON files.');
   const loaded=await window.MetaLabCompetitiveBuilds.loadFiles(shared,validation);
   if(!loaded.length)throw Error('No accepted final competitive builds found.');
   if(request!==generation)return;
   builds=loaded;manualOverride=true;live.textContent='Using your local evidence files.';status.textContent=builds.length+' accepted member observations · '+shared.retrievedAt;importBox.open=false;render();
  }catch(e){status.textContent='Import failed: '+e.message;}
 }),status);root.append(importBox,area);
 function render(){
  area.replaceChildren();if(!builds.length)return;
  const filtered=builds.filter(r=>!name||r.species===preMegaName(name));
  if(!filtered.length){area.append(el('p','No accepted build for this starting form in the loaded snapshot.'));return;}
  const select=el('select');option(select,'','Choose a published set…');
  filtered.forEach((r,i)=>option(select,String(i),(r.recommended?'Top 20 reference · ':r.topCandidate?'Top 20 candidate · ':'')+r.form+' · '+(r.item||'No item')+' · '+r.event+' #'+(r.placing??'?')));
  field(area,'Tournament build',select);area.append(el('small','References first, then candidates and other final placements. Ranking reflects team placement, not isolated set performance.'));
  const detail=el('div');area.append(detail);
  select.onchange=()=>{
   detail.replaceChildren();if(select.value==='')return;
   const r=filtered[Number(select.value)];detail.append(el('h3',displayName(r.form)),el('p',r.nature+' · '+(r.item||'No item')+' · '+r.moves.join(' / ')));
   const source=el('a',r.event+' · place '+(r.placing??'unknown'));source.href=r.sourceURL;source.target='_blank';source.rel='noopener noreferrer';detail.append(source);
   let ability=null;
   if(!r.startingAbility){
    ability=el('select');option(ability,'','Choose starting ability (assumption)…');for(const a of abilityOptions(r.form))option(ability,a,a);
    detail.append(el('p','The starting ability was not published. '+(r.megaAbility?'Mega ability: '+r.megaAbility:'')));field(detail,'Assumed starting ability',ability);
   }else detail.append(el('p','Published starting ability: '+r.startingAbility));
   let mode=null,manual=null;
   if(r.points)detail.append(el('p','Published Stat Points: '+r.points.join(' / ')));
   else{
    detail.append(el('p','Stat Points were not published. Choose a manual spread or a role template (estimate). Refine it later with the Build Optimizer.','notice'));
    mode=el('select');option(mode,'','Choose a spread…');option(mode,'manual','Manual input');for(const p of ROLE_SPREADS)option(mode,p.id,'Estimated template · '+p.label);
    field(detail,'Stat Point source',mode);manual=el('input');manual.placeholder='HP / Atk / Def / SpA / SpD / Spe';manual.hidden=true;manual.setAttribute('aria-label','Manual Stat Points');detail.append(manual);
    mode.onchange=()=>{manual.hidden=mode.value!=='manual';};
   }
   const error=el('p',undefined,'notice');
   detail.append(btn('Use this build',()=>{
    try{
     if(state.format!==initialFormat)throw Error('Format changed; reopen the picker.');
     const template=ROLE_SPREADS.find(p=>p.id===mode?.value);
     const points=r.points||template?.points||(mode?.value==='manual'&&manual.value.trim()?parseSP(manual.value):null);
     const patch=window.MetaLabCompetitiveBuilds.makeBuild(r,{ability:ability?.value,points,pointLabel:template?'estimated '+template.label:'manual'},api());
     apply(patch);dialog.close();
    }catch(e){error.textContent=e.message;}
   },'primary'),error);
  };
 }
 render();dialog.showModal();
 if(!manualOverride){
  const request=++generation;
  (async()=>{
   try{
    const response=await fetch('./competitive-feed.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error('Feed unavailable');
    const raw=await response.text();
    if(raw.length>20_000_000)throw Error('Feed too large');
    const feed=JSON.parse(raw);
    const loaded=await window.MetaLabCompetitiveBuilds.loadFeed(feed,api());
    if(request!==generation||manualOverride)return;
    const changed=feedDigest!==feed.contentDigest;
    builds=loaded;feedDigest=feed.contentDigest;feedTimestamp=feed.retrievedAt;
    live.textContent='Validated tournament snapshot: '+feedTimestamp+(Date.now()-Date.parse(feedTimestamp)>12*3600*1000?' · Older snapshot (refresh may be delayed).':'');
    if(dialog.isConnected&&changed){importBox.open=false;render();}
   }catch{
    if(request!==generation||manualOverride)return;
    live.textContent=builds.length?'Refresh unavailable. Using last validated snapshot: '+feedTimestamp:'Automatic competitive feed is not available. You can import local validated evidence below.';
   }
  })();
 }
}
window.openCompetitiveBuilds=open;
})();
