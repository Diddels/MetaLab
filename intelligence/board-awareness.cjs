'use strict';
const path = require('node:path');
const { verifiedRoot } = require('./dependencies.cjs');
const { makePolicy } = require('./policies.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const dex = Dex.mod('champions');

const FEATURES = Object.freeze(['partner', 'position', 'speed', 'denial']);
const BASELINE = 'control-v3';
const stableSpeedAbilities = new Set(['armor tail','clear body','cursed body','drought','flash fire',
  'friend guard','grassy surge','intimidate','levitate','liquid voice','overgrow','pressure','prankster',
  'psychic surge','rough skin','snow warning','technician']);
const stableSpeedItems = new Set(['','assault vest','choice band','choice specs','focus sash','life orb',
  'light clay','leftovers','mental herb','miracle seed','mystic water','shuca berry','sitrus berry','soft sand','spell tag','white herb']);
const protection = new Set(['protect','detect','spikyshield','kingsshield','silktrap','burningbulwark']);
const effect = (type, mon) => dex.getImmunity(type, mon.types) ? 2 ** dex.getEffectiveness(type, mon.types) : 0;
const lower = value => String(value ?? '').toLowerCase();
const details = value => value.split(',')[0];

function battleState(view) {
  const board = { p1:[null,null], p2:[null,null] };
  const wind = {p1:false,p2:false};
  const screens = {p1:false,p2:false};
  let roomStart = null, turn = 0, weather = '', terrain = '', uncertain = false;
  for (const line of view.events) {
    const [,tag,ident='',value='',extra=''] = line.split('|');
    const side = ident.slice(0,2);
    const slot = ident[2] === 'a' ? 0 : ident[2] === 'b' ? 1 : -1;
    const target = board[side]?.[slot];
    if (tag === 'turn') turn = Number(ident);
    else if (['switch','drag','replace'].includes(tag) && board[side] && slot >= 0) {
      board[side][slot] = {species:details(value),join:turn,stage:0,par:/\bpar\b/.test(extra),last:''};
    } else if (tag === 'faint' && target) board[side][slot] = null;
    else if (['detailschange','-formechange'].includes(tag) && target) target.species = details(value);
    else if (tag === 'move' && target) target.last = dex.moves.get(value).id;
    else if (target && ['-item','-enditem','-ability','-endability'].includes(tag)) {
      if (tag.includes('ability')) target.ability = tag === '-endability' ? null : value;
      else target.item = tag === '-enditem' ? '' : value;
    } else if (target && ['-status','-curestatus'].includes(tag) && value === 'par') target.par = tag === '-status';
    else if (target && value === 'spe' && ['-boost','-unboost','-setboost'].includes(tag) && /^-?\d+$/.test(extra)) {
      target.stage = Math.max(-6,Math.min(6,tag === '-setboost' ? Number(extra) : target.stage + (tag === '-boost' ? 1 : -1)*Number(extra)));
    } else if (tag === '-sidestart' || tag === '-sideend') {
      if (value === 'move: Tailwind') wind[side] = tag === '-sidestart';
      if (value === 'move: Aurora Veil') screens[side] = tag === '-sidestart';
    } else if (tag === '-weather') weather = ident;
    else if (tag === '-fieldstart' || tag === '-fieldend') {
      if (ident === 'move: Trick Room') roomStart = tag === '-fieldstart' ? turn : null;
      if (ident.includes('Terrain')) terrain = tag === '-fieldstart' ? ident : '';
      if (!ident.includes('Terrain') && ident !== 'move: Trick Room') uncertain = true;
    } else if (['-clearboost','-clearallboost','-clearnegativeboost','-clearpositiveboost','-swapboost','-copyboost',
      '-invertboost','-transform','swap','-start','-end'].includes(tag)) uncertain = true;
  }
  return {board, wind, screens, roomStart, weather, terrain, uncertain};
}

function profile(actor, sheets) {
  const mon = dex.species.get(actor.species);
  const sheet = sheets.find(row=>dex.species.get(row.species).baseSpecies===mon.baseSpecies);
  const ability = actor.ability === undefined ? mon.isMega ? mon.abilities[0] : sheet?.ability : actor.ability;
  const item = actor.item === undefined ? sheet?.item : actor.item;
  return {...actor, mon, sheet, ability, item};
}
const stableSpeed = profile => profile && !profile.par && stableSpeedAbilities.has(lower(profile.ability)) &&
  (stableSpeedItems.has(lower(profile.item)) || !!dex.items.get(profile.item||'').megaStone);
function atStage(speed, stage) {
  return Math.floor(stage >= 0 ? speed * (2+stage)/2 : speed*2/(2-stage));
}
function enemySpeed(profile, tailwind) {
  const base = profile.mon.baseStats.spe+20;
  const nature = dex.natures.get(profile.sheet?.nature||'');
  const low = nature.exists ? nature.minus==='spe' ? 0.9 : nature.plus==='spe' ? 1.1 : 1 : 0.9;
  const high = nature.exists ? low : 1.1;
  return [atStage(Math.floor(base*low),profile.stage),atStage(Math.floor((base+32)*high),profile.stage)]
    .map(s=>s*(tailwind ? 2 : 1));
}
function incoming(target, threats) {
  return Math.max(0,...threats.flatMap(source=>(source?.sheet?.moves||[]).map(name=>{
    const move = dex.moves.get(name);
    if (!move.basePower || move.category==='Status') return 0;
    return effect(move.type,target.mon)*Math.min(move.basePower/80,1.4);
  })));
}
function moveParts(view, action) {
  return action.split(', ').map((part,slot)=>{
    const [verb,index,rawTarget] = part.split(' ');
    const move = verb==='move' && view.request.active?.[slot]?.moves[Number(index)-1];
    return { part, verb, move: move ? dex.moves.get(move.id) : null, target:Number(rawTarget), index:Number(index) };
  });
}
function aliveHealth(condition) {
  const [hp,max] = condition.split(' ')[0].split('/').map(Number);
  return max ? hp/max : 0;
}

function makeBoardAwareness(seed, features = FEATURES) {
  const anchor = makePolicy(BASELINE,seed);
  const enabled = new Set(features);
  if (!features.every(feature=>FEATURES.includes(feature))) throw Error('Unknown Board Awareness feature');
  return (view, actions) => {
    const proposed = anchor(view,actions);
    if (!proposed || !enabled.size || !view.request?.active || view.request.forceSwitch || actions.length===1) return proposed;
    const state = battleState(view), side = view.side, foe = side==='p1'?'p2':'p1';
    const allies = state.board[side].map(actor=>actor&&profile(actor,view.sheets[side]));
    const enemies = state.board[foe].map(actor=>actor&&profile(actor,view.sheets[foe]));
    const own = view.request.side.pokemon;
    const threats = allies.map(actor=>actor ? incoming(actor,enemies) : 0);
    const reserves = own.filter(actor=>!actor.active&&!actor.condition.endsWith(' fnt'));
    const enemyBounds = state.uncertain ? [] : enemies.filter(stableSpeed).map(enemy=>enemySpeed(enemy,state.wind[foe]));
    const allEnemySpeeds = enemyBounds.length === enemies.filter(Boolean).length && enemyBounds.length > 0;
    const slowReserves = allEnemySpeeds ? reserves.filter(mon=>mon.stats?.spe < Math.min(...enemyBounds.map(([min])=>min))) : [];
    const proposedParts = moveParts(view,proposed);
    let best = proposed, bestScore = -Infinity;

    for (const action of actions) {
      const pairs = moveParts(view,action);
      if (pairs.length!==proposedParts.length) continue;
      let score = 0;
      for (const [slot,command] of pairs.entries()) {
        const partner = pairs[1-slot];
        const actor = allies[slot];
        const other = allies[1-slot];
        const move = command.move;
        if (command.part!==proposedParts[slot].part) score-=18;
        if (command.part!==proposedParts[slot].part && command.part.includes(' mega')!==proposedParts[slot].part.includes(' mega')) score-=16;
        if (!actor || !move) continue;
        const attacks = partner?.move?.category!=='Status' && !!partner?.move;
        const hp = aliveHealth(own[slot].condition);
        const setter = actor.sheet?.moves.includes('Trick Room');
        if (enabled.has('partner')) {
          if (move.target==='allAdjacent' && other && partner?.verb==='move' && !protection.has(partner.move?.id)) {
            const immune = move.type==='Ground'&&other.ability==='Levitate';
            if (!immune) score-=38*effect(move.type,other.mon);
          }
          if (attacks && protection.has(move.id) && !protection.has(actor.last) && hp<=0.45 && threats[slot]>=1.7) score+=24;
        }
        if (enabled.has('position') && setter && slowReserves.length && !state.uncertain) {
          if (move.id==='trickroom' && state.roomStart===null && attacks) score+=24;
          if (state.roomStart!==null && view.turn-state.roomStart>=4 && attacks &&
              protection.has(move.id) && !protection.has(actor.last) && threats[slot]>=1.5) score+=24;
        }
        if (enabled.has('speed') && attacks && move.id==='tailwind' && state.roomStart===null && !state.wind[side] &&
            allEnemySpeeds && stableSpeed(other) && own[1-slot]?.stats?.spe) {
          const partnerSpeed = atStage(own[1-slot].stats.spe,other.stage);
          if (enemyBounds.some(([min,max])=>partnerSpeed<min && partnerSpeed*2>=max)) score+=25;
        }
        if (enabled.has('speed') && move.id==='auroraveil' && attacks && !state.screens[side] &&
            state.weather==='Snowscape' && hp>0.45 && !dex.items.get(own[slot].item).isChoice) score+=20;
        if (enabled.has('denial') && !state.uncertain && move.priority>0 && command.target>0 && enemies[command.target-1]) {
          const target = enemies[command.target-1];
          const grounded = target.ability!==null && target.ability!==undefined && target.item!==null && target.item!==undefined &&
            !target.mon.types.includes('Flying') && target.ability!=='Levitate' && dex.items.get(target.item).id!=='airballoon';
          const blocked = enemies.some(enemy=>enemy?.ability==='Armor Tail' || enemy?.ability==='Queenly Majesty' || enemy?.ability==='Dazzling') ||
            (state.terrain==='move: Psychic Terrain' && grounded);
          if (blocked) score-=48;
          else if (move.id==='fakeout' && attacks && view.turn-actor.join===1 && target.sheet &&
              !target.mon.types.includes('Ghost') && !['Inner Focus','Shield Dust'].includes(target.ability)) {
            if (target.sheet.moves.some(name=>name==='Trick Room'||name==='Tailwind')) score+=24;
            if (protection.has(target.last) && target.sheet.moves.includes('Protect')) score-=7;
          }
        }
      }
      if (score>bestScore || score===bestScore && action===proposed) {best=action;bestScore=score;}
    }
    return best;
  };
}

module.exports = { BASELINE, FEATURES, makeBoardAwareness };
