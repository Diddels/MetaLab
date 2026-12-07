'use strict';

const { createHash } = require('node:crypto');
const { FORMAT } = require('./engine.cjs');
const { dex } = require('./stat-point-rules.cjs');

const BO3 = FORMAT + 'bo3';
const SINGLES = 'gen9championsbssregmd';
const FORMAT_IDS = new Set([FORMAT, BO3, SINGLES]);
const STAGES = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion'];
const STAGE_TAGS = new Set(['-boost', '-unboost', '-setboost', '-clearboost', '-clearnegativeboost',
  '-clearpositiveboost', '-swapboost', '-copyboost', '-invertboost', '-clearallboost']);
const PASSIVE_TAGS = new Set(['', 'player', 'gen', 'tier', 'rated', 'rule', 'poke', 'clearpoke',
  'teampreview', 'teamsize', 'gametype', 't:', 'c', 'c:', 'j', 'J', 'l', 'L', 'n', 'N',
  'html', 'uhtml', 'uhtmlchange', 'raw', 'inactive', 'inactiveoff', 'upkeep', 'debug', 'seed',
  'start', 'win', 'tie', '-resisted', '-supereffective', '-miss', '-fail', '-immune', '-notarget',
  '-hint', '-message', '-singleturn']);
const ORDER_EFFECTS = new Set(['quickclaw', 'custapberry', 'quickdraw', 'afteryou', 'quash',
  'stall', 'laggingtail', 'fullincense', 'round', 'pledge', 'firepledge', 'grasspledge', 'waterpledge', 'instruct', 'dancer']);
const UNTRACKED_SWAPS = new Set(['speedswap', 'skillswap', 'powersplit', 'guardsplit']);
const HOLDING_ITEMS = new Set(['', 'assaultvest', 'choicespecs', 'choiceband', 'focussash',
  'lifeorb', 'lightclay', 'sitrusberry', 'chopleberry', 'shucaberry', 'lumberry', 'leftovers',
  'rockyhelmet', 'covertcloak', 'safetygoggles', 'mysticwater', 'miracleseed', 'softsand',
  'eviolite', 'weaknesspolicy', 'clearamulet', 'whiteherb', 'heatrock', 'damprock', 'icyrock',
  'smoothrock', 'metalcoat', 'expertbelt']);
const SPEED_NEUTRAL_ABILITIES = new Set(['roughskin', 'pressure', 'flashfire', 'dragonsmaw',
  'clearbody', 'cursedbody', 'armortail', 'intimidate', 'innerfocus', 'regenerator', 'rockhead',
  'serenegrace', 'overgrow', 'blaze', 'torrent', 'technician', 'adaptability', 'poisonheal',
  'defiant', 'competitive', 'friendguard', 'snowwarning', 'drought', 'drizzle', 'sandstream',
  'grassysurge', 'psychicsurge', 'protean', 'hypercutter', 'magicbounce', 'levitate',
  'pixilate', 'aerilate', 'refrigerate', 'scrappy', 'multiscale', 'battlearmor',
  'sturdy', 'shedskin', 'shellarmor', 'hospitality', 'moldbreaker', 'filter', 'toughclaws',
  'teravolt', 'turboblaze', 'infiltrator', 'sniper', 'punkrock', 'owntempo', 'sandforce']);

const toID = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const effectID = value => toID(String(value ?? '').replace(/^(?:move|item|ability):\s*/i, ''));
const sideOf = value => /^p[12](?=[:ab ]|$)/.exec(value ?? '')?.[0] ?? null;
const stages = () => Object.fromEntries(STAGES.map(stat => [stat, 0]));
const identified = (catalogue, value) => catalogue.get(value ?? '').exists ? catalogue.get(value).name : null;

function seriesMetadata(lines, format, gameId) {
  if (format !== BO3) return { seriesId: null, gameIndex: null, linkage: 'not-applicable' };
  const rooms = new Set();
  const indices = new Set();
  let pairedMarker = false;
  for (const line of lines.filter(line => line.startsWith('|uhtml|bestof|'))) {
    let hasRoom = false;
    let hasIndex = false;
    for (const found of line.matchAll(/href=["']\/(game-bestof3-gen9championsvgc2026regmdbo3-\d+)(?:-[a-z0-9]+)?["']/gi)) {
      rooms.add(found[1].toLowerCase());
      hasRoom = true;
    }
    for (const found of line.replace(/<[^>]*>/g, ' ').matchAll(/\bGame\s+([1-3])\b/gi)) {
      indices.add(Number(found[1]));
      hasIndex = true;
    }
    pairedMarker ||= hasRoom && hasIndex;
  }
  if (!pairedMarker || rooms.size !== 1 || indices.size !== 1 || [...rooms][0].endsWith('-' + gameId)) {
    return { seriesId: null, gameIndex: null, linkage: rooms.size || indices.size ? 'ambiguous' : 'missing' };
  }
  return { seriesId: [...rooms][0], gameIndex: [...indices][0], linkage: 'protocol-room' };
}

function readHP(raw, synthetic) {
  if (raw === '0 fnt') return { unit: 'fainted', value: 0 };
  const value = /^(\d+)\/(\d+)([rgy])?(?:\s+([a-z]+))?$/.exec(raw ?? '');
  if (!value) return null;
  const hp = Number(value[1]);
  const max = Number(value[2]);
  if (!Number.isSafeInteger(hp) || !Number.isSafeInteger(max) || max < 1 || hp > max) return null;
  if (max !== 100 && !synthetic) return {
    unit: 'unverified-hp', value: hp > 0 ? 1 : 0, status: value[4] ?? null
  };
  return { unit: max === 100 ? 'showdown-percent' : 'exact', value: hp, ...(max === 100 ? {} : { max }),
    color: value[3] ?? null, status: value[4] ?? null };
}

function readSheet(payload) {
  const members = payload.split(']').map(row => {
    const [label, rawSpecies, rawItem, rawAbility, rawMoves, rawNature, points, , ivs, , rawLevel] = row.split('|');
    const species = identified(dex.species, rawSpecies || label);
    if (!species || rawItem === undefined || !rawAbility || !rawMoves || points || ivs) return null;
    const item = rawItem ? identified(dex.items, rawItem) : '';
    const ability = identified(dex.abilities, rawAbility);
    const moves = rawMoves.split(',').map(move => identified(dex.moves, move));
    const nature = identified(dex.natures, rawNature);
    if (item === null || !ability || moves.some(move => !move) || moves.length !== 4) return null;
    return { species, item, ability, moves, nature, level: rawLevel ? Number(rawLevel) : null, statPoints: null };
  });
  return members.length === 6 && members.every(Boolean) &&
    new Set(members.map(member => dex.species.get(member.species).baseSpecies)).size === members.length ? members : null;
}

function orderingMove(action) {
  const move = dex.moves.get(action.move);
  return move.exists && move.category !== 'Status' && move.priority === 0 &&
    !move.onModifyPriority && !move.onFractionalPriority && !move.selfSwitch && !action.called &&
    !move.flags.charge && !['round', 'pursuit', 'focuspunch', 'shelltrap'].includes(move.id);
}

function speedState(actor, state) {
  if (!actor || !actor.form || actor.level !== 50 || !actor.registered || !actor.hp?.value || actor.status === 'par' ||
      !Number.isInteger(actor.stages?.spe) || actor.volatiles.length || actor.item === null || actor.ability === null) return false;
  const item = dex.items.get(actor.item);
  return SPEED_NEUTRAL_ABILITIES.has(toID(actor.ability)) &&
    (HOLDING_ITEMS.has(toID(actor.item)) || !!item.megaStone) &&
    state.field.every(effect => effect === 'trickroom') &&
    !state.sides[actor.side].some(effect => effect === 'grasspledge' || effect === 'swamp');
}

function parseReplay(bytes, { synthetic = false } = {}) {
  if (!Buffer.isBuffer(bytes) && typeof bytes !== 'string') throw TypeError('Expected original UTF-8 replay JSON');
  if (typeof synthetic !== 'boolean') throw TypeError('Expected a boolean synthetic trace flag');
  const digest = createHash('sha256').update(bytes).digest('hex');
  let data;
  try { data = JSON.parse(String(bytes).replace(/^\uFEFF/, '')); }
  catch { throw TypeError('Invalid UTF-8 replay JSON'); }
  const format = data?.formatid;
  const id = typeof data?.id === 'string' && /^(?:battle-)?(gen[0-9][a-z0-9]+-\d+)(?:-[a-z0-9]+)?$/i.exec(data.id);
  if (!FORMAT_IDS.has(format) || !id || !id[1].startsWith(format + '-') || typeof data.log !== 'string') {
    throw TypeError('Expected a supported Champions M-D replay');
  }
  const lines = data.log.split(/\r?\n/);
  const gameType = format === SINGLES ? 'singles' : 'doubles';
  const gameTypes = new Set(lines.filter(line => line.startsWith('|gametype|')));
  if (gameTypes.size !== 1 || !gameTypes.has('|gametype|' + gameType) || lines.some(line => line.startsWith('|split|'))) {
    throw TypeError('Replay must contain a coherent public Champions battle log');
  }
  const source = { kind: synthetic ? 'synthetic' : 'showdown-replay', digest, format, gameType, gameId: id[1],
    ...seriesMetadata(lines, format, id[1]) };
  const observed = [];
  const order = [];
  const damage = [];
  const hpReadings = [];
  const issues = [];
  const sheets = new Map();
  const active = new Map();
  const identities = new Map();
  const actorCount = { p1: 0, p2: 0 };
  const actors = new Map();
  const field = new Set();
  const sides = { p1: new Set(), p2: new Set() };
  const blockedTurns = new Set();
  let weather = null;
  let turn = 0;
  let revision = 0;
  let unresolvedState = false;
  let startSeen = false;
  let action = null;
  let lineNumber = 0;
  let protocolTag = '';

  const emit = (kind, fields) => {
    const event = { id: 'event-' + (observed.length + 1), kind, line: lineNumber, turn, ...fields };
    observed.push(event);
    return event;
  };
  const invalidate = reason => {
    issues.push({ line: lineNumber, turn, reason, tag: /^[a-z-]+$/.test(protocolTag) ? protocolTag : null });
    blockedTurns.add(turn);
    unresolvedState = true;
    revision++;
  };
  const actorAt = reference => {
    const match = /^(p[12][ab]): (.+)$/.exec(reference ?? '');
    const actor = match && active.get(match[1]);
    return actor && actor.label === match[2] ? actor : null;
  };
  const snapshot = actor => ({
    actorId: actor.id, side: actor.side, form: actor.form, level: actor.level,
    registered: actor.registered, hp: actor.hp, item: actor.item, itemSource: actor.itemSource,
    ability: actor.ability, abilitySource: actor.abilitySource, stages: actor.stages && { ...actor.stages },
    status: actor.status, volatiles: [...actor.volatiles].sort()
  });
  const state = () => ({
    weather, terrain: [...field].find(effect => effect.endsWith('terrain')) ?? null,
    trickRoom: field.has('trickroom'), field: [...field].sort(),
    tailwind: { p1: sides.p1.has('tailwind'), p2: sides.p2.has('tailwind') },
    sides: { p1: [...sides.p1].sort(), p2: [...sides.p2].sort() }
  });

  function bindSet(actor) {
    const species = dex.species.get(actor.form);
    actor.registered = sheets.get(actor.side)?.find(member => dex.species.get(member.species).baseSpecies === species.baseSpecies) ?? null;
    if (actor.itemSource === null && actor.registered) {
      actor.item = actor.registered.item;
      actor.itemSource = 'registered';
    }
    actor.ability = actor.registered?.ability ?? null;
    actor.abilitySource = actor.ability ? 'registered' : null;
    if (species.isMega && actor.registered && actor.item && dex.items.get(actor.item).megaStone) {
      actor.ability = species.abilities[0];
      actor.abilitySource = 'catalogue-active-form';
    }
  }

  for (const line of lines) {
    lineNumber++;
    if (!line.startsWith('|')) continue;
    const [, tag, arg, value, extra, ...flags] = line.split('|');
    protocolTag = tag;
    switch (tag) {
    case 'start':
      startSeen = true;
      emit('start', {});
      break;
    case 'turn':
      if (!/^[1-9]\d{0,3}$/.test(arg) || Number(arg) <= turn) throw TypeError('Invalid replay turn chronology');
      if (!startSeen || Number(arg) !== turn + 1) invalidate('turn-state-gap');
      turn = Number(arg);
      action = null;
      emit(tag, {});
      break;
    case 'showteam': {
      const team = readSheet(line.split('|').slice(3).join('|'));
      if (!['p1', 'p2'].includes(arg) || !team || sheets.has(arg)) { invalidate('ambiguous-team-sheet'); break; }
      sheets.set(arg, team);
      emit('team-sheet', { side: arg, members: team });
      revision++;
      break;
    }
    case 'switch': case 'drag': case 'replace': {
      const found = /^(p[12][ab]): (.+)$/.exec(arg ?? '');
      const [rawForm, ...details] = (value ?? '').split(', ');
      const form = identified(dex.species, rawForm);
      const hp = readHP(extra, synthetic);
      if (!found || !form || !hp) { invalidate('unresolved-switch'); break; }
      const [, slot, label] = found;
      const side = sideOf(slot);
      const species = dex.species.get(form);
      const key = JSON.stringify([side, label, species.baseSpecies]);
      const actor = identities.get(key) ?? {
        id: side + '-' + ++actorCount[side], side, label, item: null, itemSource: null
      };
      if (tag === 'replace') invalidate('identity-revealed');
      Object.assign(actor, {
        form, hp, status: hp.status ?? null, stages: stages(), volatiles: new Set(),
        level: Number(details.find(detail => /^L\d+$/.test(detail))?.slice(1)) || null
      });
      bindSet(actor);
      identities.set(key, actor);
      actors.set(actor.id, actor);
      active.set(slot, actor);
      const event = emit(tag, { actorId: actor.id, slot, form, level: actor.level, hp });
      hpReadings.push({ eventId: event.id, target: snapshot(actor), unresolvedState: unresolvedState || !startSeen });
      revision++;
      break;
    }
    case 'detailschange': case '-formechange': {
      const actor = actorAt(arg);
      const form = identified(dex.species, (value ?? '').split(', ')[0]);
      if (!actor || !form) { invalidate('unresolved-form-change'); break; }
      actor.form = form;
      bindSet(actor);
      emit('form', { actorId: actor.id, form });
      revision++;
      break;
    }
    case '-mega': {
      const actor = actorAt(arg);
      if (!actor || !dex.species.get(actor.form).isMega) { invalidate('unresolved-mega-timing'); break; }
      const item = identified(dex.items, extra);
      emit('mega', { actorId: actor.id, form: actor.form, stone: item });
      revision++;
      break;
    }
    case '-item': case '-enditem': case '-ability': case '-endability': {
      const actor = actorAt(arg);
      if (!actor) { invalidate('unresolved-item-or-ability'); break; }
      const item = tag.includes('item');
      const name = identified(item ? dex.items : dex.abilities, value);
      const key = item ? 'item' : 'ability';
      actor[key] = tag === '-enditem' ? '' : tag === '-endability' ? null : name;
      actor[key + 'Source'] = 'observed-event';
      emit(item ? 'item' : 'ability', { actorId: actor.id, value: name, ended: tag.startsWith('-end') });
      if (ORDER_EFFECTS.has(toID(name))) blockedTurns.add(turn);
      revision++;
      break;
    }
    case '-weather': {
      weather = effectID(arg) === 'none' ? null : effectID(arg);
      emit('weather', { weather, upkeep: value === '[upkeep]' });
      revision++;
      break;
    }
    case '-fieldstart': case '-fieldend': case '-sidestart': case '-sideend': {
      const side = tag.startsWith('-side') ? sideOf(arg) : null;
      const effect = effectID(side ? value : arg);
      if (!effect || (tag.startsWith('-side') && !side)) { invalidate('unresolved-field-effect'); break; }
      const destination = side ? sides[side] : field;
      const started = tag.endsWith('start');
      if (started) destination.add(effect);
      else destination.delete(effect);
      emit('condition', { side, effect, started });
      revision++;
      break;
    }
    case '-status': case '-curestatus': case '-start': case '-end': {
      const actor = actorAt(arg);
      if (!actor) { invalidate('unresolved-actor-condition'); break; }
      const started = tag === '-status' || tag === '-start';
      const effect = effectID(value);
      if (tag.includes('status')) actor.status = started ? effect : null;
      else if (started) actor.volatiles.add(effect);
      else actor.volatiles.delete(effect);
      emit('actor-condition', { actorId: actor.id, effect, started, status: tag.includes('status') });
      if (ORDER_EFFECTS.has(effect)) blockedTurns.add(turn);
      revision++;
      break;
    }
    case 'move': {
      const actor = actorAt(arg);
      const target = actorAt(extra);
      const move = identified(dex.moves, value);
      if (!actor || !move) { invalidate('unresolved-move'); action = null; break; }
      const event = emit('move', { actorId: actor.id, move, targetId: target?.id ?? null });
      const next = {
        eventId: event.id, turn, user: snapshot(actor), target: target ? snapshot(target) : null, move,
        called: flags.some(flag => flag.startsWith('[from]') || flag === '[still]'),
        state: state(), revision, unresolvedState: unresolvedState || !startSeen,
        partners: [...active.values()].filter(member => member.hp?.value && member !== actor && member !== target)
          .map(member => ({ side: member.side, ability: member.ability })),
        critical: false, damageEvents: 0
      };
      if (action && action.user.side !== next.user.side) order.push({ first: action, second: next });
      if (next.called || ORDER_EFFECTS.has(toID(move))) blockedTurns.add(turn);
      action = next;
      break;
    }
    case '-crit':
      if (action) action.critical = true;
      emit('critical-hit', { targetId: actorAt(arg)?.id ?? null });
      break;
    case '-damage': case '-heal': case 'faint': {
      const actor = actorAt(arg);
      const hp = tag === 'faint' ? readHP('0 fnt', synthetic) : readHP(value, synthetic);
      if (!actor || !hp) { invalidate('unresolved-hp'); break; }
      const before = actor.hp;
      actor.hp = hp;
      if (hp.status) actor.status = hp.status;
      const residual = !!extra?.startsWith('[from]');
      const event = emit(tag === '-damage' ? 'damage' : tag === '-heal' ? 'heal' : 'faint',
        { actorId: actor.id, hp, residual });
      hpReadings.push({ eventId: event.id, target: snapshot(actor), unresolvedState: unresolvedState || !startSeen });
      if (tag === '-damage') {
        if (action) action.damageEvents++;
        damage.push({ eventId: event.id, actorId: actor.id, action, before, after: hp, residual });
      }
      if (tag === 'faint') revision++;
      break;
    }
    case '-hitcount':
      if (action) action.multiHit = true;
      emit('hit-count', { targetId: actorAt(arg)?.id ?? null, count: /^\d+$/.test(value) ? Number(value) : null });
      break;
    case '-activate': case '-prepare': case '-singlemove': case 'cant': {
      const effect = effectID(value);
      if (tag !== '-activate' || ORDER_EFFECTS.has(effect) || !['protect', 'substitute'].includes(effect)) revision++;
      if (ORDER_EFFECTS.has(effect) || tag === '-prepare') blockedTurns.add(turn);
      if (tag === '-activate' && UNTRACKED_SWAPS.has(effect)) invalidate('untracked-persistent-modifier');
      emit('activation', { actorId: actorAt(arg)?.id ?? null, effect, tag });
      break;
    }
    default:
      if (!STAGE_TAGS.has(tag)) {
        if (!PASSIVE_TAGS.has(tag)) invalidate('unsupported-protocol-event');
        break;
      }
      if (tag === '-clearallboost') {
        for (const actor of active.values()) actor.stages = stages();
        emit('stage', { actorId: null, stat: null, tag, change: null });
      } else {
        const actor = actorAt(arg);
        if (!actor) { invalidate('unresolved-stage-actor'); break; }
        const amount = /^-?\d+$/.test(extra ?? '') ? Number(extra) : null;
        if (tag === '-clearboost') actor.stages = stages();
        else if (tag === '-clearnegativeboost' && actor.stages) {
          for (const key of STAGES) actor.stages[key] = Math.max(0, actor.stages[key]);
        } else if (tag === '-clearpositiveboost' && actor.stages) {
          for (const key of STAGES) actor.stages[key] = Math.min(0, actor.stages[key]);
        } else if (tag === '-invertboost' && actor.stages) {
          for (const key of STAGES) actor.stages[key] = -actor.stages[key] || 0;
        } else if (actor.stages && STAGES.includes(value) && amount !== null &&
            ['-boost', '-unboost', '-setboost'].includes(tag)) {
          const points = tag === '-setboost' ? amount : actor.stages[value] + (tag === '-boost' ? amount : -amount);
          actor.stages[value] = Math.max(-6, Math.min(6, points));
        } else actor.stages = null;
        emit('stage', { actorId: actor.id, stat: STAGES.includes(value) ? value : null, tag, change: amount });
      }
      if (!['-boost', '-unboost', '-setboost'].includes(tag) || value === 'spe') revision++;
    }
  }

  for (const pair of order) {
    const { first, second } = pair;
    if (first.unresolvedState || second.unresolvedState || blockedTurns.has(first.turn) ||
        first.revision !== second.revision) pair.reason = 'order-context-changed';
    else if (!orderingMove(first) || !orderingMove(second)) pair.reason = 'move-priority-or-execution-unresolved';
    else if (!speedState(first.user, first.state) || !speedState(second.user, first.state)) pair.reason = 'effective-speed-unresolved';
    else pair.reason = null;
  }
  return {
    schemaVersion: 1, kind: 'metalab-replay-observations', source, observed,
    derived: { actors: [...actors.values()].map(snapshot), order, damage, hpReadings }, issues
  };
}

module.exports = { parseReplay };
