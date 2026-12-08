'use strict';
const path = require('node:path');
const { Worker, isMainThread, parentPort } = require('node:worker_threads');
const { createBattle } = require('../engine.cjs');
const { makePolicy } = require('../policies.cjs');
const { verifiedRoot } = require('../dependencies.cjs');
const { digest } = require('../seeds.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const dex = Dex.mod('champions');
const SHIELD = new Set(['protect','detect','spikyshield','kingsshield','silktrap','burningbulwark']);
const SUPPORT = new Set(['tailwind','trickroom','auroraveil','icywind','electroweb']);
const KO_RISK = ['brn','tox','psn'];
const TYPE_TO_STAB = {pixilate:'Fairy',aerilate:'Flying',refrigerate:'Ice',galvanize:'Electric'};
const mon = text => dex.species.get(text.split(',')[0]);
const effect = (type, species) => dex.getImmunity(type,species.types) ? 2**dex.getEffectiveness(type,species.types) : 0;

function board(view) {
  const foe=view.side==='p1'?'p2':'p1', slots=[null,null];
  let room=false, weather='', terrain='';
  for(const line of view.events){
    const [,tag,a='',b='',c='']=line.split('|');
    const slot=a.startsWith(foe+'a: ')?0:a.startsWith(foe+'b: ')?1:-1;
    if(slot>=0 && ['switch','drag','replace'].includes(tag)) slots[slot]={mon:mon(b),hp:Number(c.split('/')[0])/100};
    else if(slot>=0 && ['detailschange','-formechange'].includes(tag) && slots[slot]) slots[slot].mon=mon(b);
    else if(slot>=0 && tag==='faint') slots[slot]=null;
    else if(slot>=0 && slots[slot] && ['-damage','-heal'].includes(tag))slots[slot].hp=Number(b.split('/')[0])/100;
    if(tag==='-weather') weather=a;
    if(tag==='-fieldstart' && a==='move: Trick Room') room=true;
    if(tag==='-fieldend' && a==='move: Trick Room') room=false;
    if(tag==='-fieldstart' && a.includes('Terrain')) terrain=a;
    if(tag==='-fieldend' && a===terrain) terrain='';
  }
  return {room,weather,terrain,slots:slots.map(e=>e && {...e,sheet:view.sheets[foe].find(set=>dex.species.get(set.species).baseSpecies===e.mon.baseSpecies)})};
}

function options(view, action) {
  return action.split(', ').map((text,slot)=>{
    const [verb,index,target]=text.split(' ');
    const member=view.request.side.pokemon[(verb==='switch'?Number(index)-1:slot)];
    const known=view.request.active[slot]?.moves[Number(index)-1];
    return {text,verb,target:Number(target),member,move:verb==='move'&&known ? dex.moves.get(known.id):null};
  });
}
function typeOf(action) {
  const {move,member}=action;
  const {ability}=member;
  if(ability==='liquidvoice' && move.flags.sound)return 'Water';
  return move.type==='Normal' ? TYPE_TO_STAB[ability] || move.type : move.type;
}
function threat(species, enemy) {
  return Math.max(0,...(enemy?.sheet?.moves??[]).map(name=>{
    const move=dex.moves.get(name);
    return Math.min(1.6,(move.basePower || 0)/80)*effect(move.type,species);
  }));
}
function rank(view, state, parts, weights) {
  let score=0;
  for(const [slot,action] of parts.entries()) {
    const {member,move}=action;
    if(!member)continue;
    const species=mon(member.details);
    const [hp,max]=member.condition.split(' ')[0].split('/').map(Number);
    const status=member.condition.split(' ')[1];
    const incoming=Math.max(...state.slots.map(enemy=>threat(species,enemy)));
    if(action.verb==='switch') score+=weights.switch*(1-0.65*incoming);
    if(!move)continue;
    const ally=parts[1-slot];
    if(SHIELD.has(move.id)) {
      const sand=state.weather==='Sandstorm' && !species.types.some(type=>['Rock','Ground','Steel'].includes(type)) &&
        !['sandrush','sandveil','sandforce','overcoat','magicguard'].includes(member.ability) &&
        !['safetygoggles','leftovers'].includes(member.item);
      if((sand || KO_RISK.includes(status)) && hp<=Math.floor(max/16)) score-=weights.guard+12;
      else if(max && hp/max<0.42 && incoming>=1.5 && ally?.move?.basePower)score+=weights.guard;
    }
    if(SUPPORT.has(move.id)) {
      if(move.id==='trickroom' && state.room)score-=weights.speed;
      else if(ally?.move?.basePower && incoming<2)score+=weights.speed;
    }
    if(!move.basePower || action.target<0)continue;
    const type=typeOf(action);
    const spread=['allAdjacent','allAdjacentFoes'].includes(move.target);
    const targets=spread?state.slots:state.slots.slice(Math.max(0,(action.target||1)-1),Math.max(0,(action.target||1)-1)+1);
    for(const enemy of targets.filter(Boolean)){
      const multiplier=effect(type,enemy.mon);
      const base=move.basePower*multiplier*(species.types.includes(type)?1.5:1)*(spread?0.75:1)/100;
      const accuracy=typeof move.accuracy==='number'?move.accuracy/100:1;
      score+=weights.attack*base*accuracy + weights.risk*base*(1-accuracy);
      if(move.id==='fakeout' && enemy.mon.types.includes('Ghost'))score-=16;
      if(move.priority>0 && state.terrain==='move: Psychic Terrain' && !enemy.mon.types.includes('Flying') && enemy.sheet?.ability!=='Levitate')score-=16;
    }
    if(move.target==='allAdjacent' && ally?.member && !SHIELD.has(ally.move?.id)){
      const recipient=mon(ally.member.details);
      const immune=type==='Ground'&&ally.member.ability==='levitate';
      if(!immune)score-=weights.ally*effect(type,recipient);
    }
  }
  return score;
}
function policy(config, seed) {
  const reference=makePolicy(config.base,seed);
  return (view, legal)=>{
    const anchor=reference(view,legal);
    if(view.request?.teamPreview && config.preview) {
      const selected=config.preview;
      if(!legal.includes(selected))throw Error('Registered team selection is illegal');
      return {choice:selected,anchor};
    }
    if(!config.weights || !anchor || !view.request?.active || view.request.forceSwitch || legal.length<2)return {choice:anchor,anchor};
    const base=options(view,anchor);
    const state=board(view);
    let best=rank(view,state,base,config.weights), choice=anchor;
    for(const action of legal) {
      const parts=action.split(', ');
      if(parts.filter((text,i)=>text!==base[i].text).length!==1)continue;
      const candidate=options(view,action);
      const value=rank(view,state,candidate,config.weights)-config.weights.change;
      if(value>best) {best=value;choice=action;}
    }
    return {choice,anchor};
  };
}
function game(job) {
  const {spec,idx}=job;
  const n=Math.floor(idx/4), swap=idx%4>=2, arm=idx%2;
  const opponent=spec.opponents[n%spec.opponents.length];
  const own=arm?spec.candidate:spec.reference;
  const key=spec.seedKey+'/'+n;
  const seed='gen5,'+digest(key+'/mechanics').slice(0,16);
  const a=swap?'p2':'p1', b=swap?'p1':'p2';
  const pilot=policy(own.policy,key+'/own'), enemy=policy(opponent.policy,key+'/opponent');
  try{
    const match=createBattle({teams:{[a]:own.team,[b]:opponent.team},seed});
    const history=[];
    let example=null;
    while(!match.terminalResult()){
      if(history.length>=spec.decisionLimit)throw Error('Decision limit exceeded');
      const av=match.observe(a), bv=match.observe(b);
      const al=match.legalActions(a), bl=match.legalActions(b);
      const p=pilot(av,al), q=enemy(bv,bl);
      const branch=spec.branch;
      let first=p.choice, second=q.choice;
      if(branch && history.length===0) [first,second]=branch.preview;
      if(branch && history.length===1) {
        first=arm?branch.alternate:branch.original;
        if(n%2===0)second=branch.reply;
      }
      if((al.length?!al.includes(first):first!==null) || (bl.length?!bl.includes(second):second!==null))throw Error('Illegal registered joint action');
      if(spec.traceSamples && arm && n<spec.traceSamples && history.length===1 &&
          !branch && p.choice!==p.anchor && typeof p.anchor==='string') {
        example={preview:history[0],original:p.choice,alternate:p.anchor,reply:q.choice,opponent:n%spec.opponents.length};
      }
      history.push([first,second]);
      match.step({[a]:first,[b]:second});
      if(example && history.length===2){
        const opening=match.observe(a).events.slice(av.events.length);
        example.signals={ownFaints:opening.filter(line=>line.startsWith('|faint|'+a)).length,
          foeFaints:opening.filter(line=>line.startsWith('|faint|'+b)).length};
      }
    }
    const result=match.terminalResult();
    return {o:result.winner===null?'D':result.winner===a?'W':'L',turns:result.turns,
      trace:digest(JSON.stringify([seed,history,result,match.observe(a).events])),...(example?{example}:{})};
  }catch(error){return {o:/Unsupported/.test(error.message)?'U':'F',reason:error.message.split('\n')[0]};}
}

class Pool {
  constructor(count) {
    this.workers=Array.from({length:count},()=>new Worker(__filename,{resourceLimits:{maxOldGenerationSizeMb:256}}));
    for(const worker of this.workers)worker.on('error',error=>{this.error=error;});
  }
  async evaluate(jobs) {
    if(this.error)throw this.error;
    const lists=this.workers.map(()=>[]);
    jobs.forEach((job,i)=>lists[i%lists.length].push({uid:job.uid,spec:job.spec,idx:job.idx,index:i}));
    const results=await Promise.all(this.workers.map((worker,i)=>new Promise((resolve,reject)=>{
      if(!lists[i].length){resolve([]);return;}
      const clear=()=>{worker.off('message',onMessage);worker.off('error',onError);worker.off('exit',onExit);};
      const onMessage=rows=>{clear();resolve(rows);};
      const onError=error=>{clear();reject(error);};
      const onExit=code=>{clear();reject(Error('Simulation worker exited '+code));};
      worker.on('message',onMessage);worker.on('error',onError);worker.on('exit',onExit);
      worker.postMessage(lists[i]);
    })));
    return results.flat().sort((x,y)=>x.index-y.index);
  }
  close() { return Promise.all(this.workers.map(worker=>worker.terminate())); }
}

if(!isMainThread)parentPort.on('message',jobs=>parentPort.postMessage(jobs.map(job=>({uid:job.uid,index:job.index,result:game(job)}))));
module.exports = { policy, game, Pool };
