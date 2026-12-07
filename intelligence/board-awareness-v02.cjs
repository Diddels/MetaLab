'use strict';
const path = require('node:path');
const { verifiedRoot } = require('./dependencies.cjs');
const { makePolicy } = require('./policies.cjs');
const { makeBoardAwareness, BASELINE } = require('./board-awareness.cjs');
const { Dex } = require(path.join(verifiedRoot('showdown'), 'dist/sim'));
const dex = Dex.mod('champions');
const shield = new Set(['protect', 'detect', 'spikyshield', 'kingsshield', 'silktrap', 'burningbulwark']);
const stableAbility = new Set(['armortail','cursedbody','clearbody','intimidate','lightningrod','liquidvoice',
  'levitate','roughskin','grassysurge','prankster','flashfire','adaptability','overgrow']);
const stableItem = new Set(['','focussash','miracleseed','rockyhelmet','sitrusberry','mysticwater',
  'assaultvest','lifeorb','charcoal','leftovers','shucaberry','metalcoat','softsand','spelltag','clearamulet']);
const modes = ['partner','survival','position','denial','combined','switch-safety'];

function decode(view, action, slot) {
  const command = action?.split(', ')[slot];
  const [verb, index, target] = (command || '').split(' ');
  const move = verb === 'move' && view.request.active[slot]?.moves[Number(index) - 1];
  return { verb, index: Number(index), target: Number(target), command, move: move && dex.moves.get(move.id) };
}

function health(member) {
  const [hp, max] = member.condition.split(' ')[0].split('/').map(Number);
  return { hp, max, status: member.condition.split(' ')[1] };
}

function viewState(view) {
  const foe = view.side === 'p1' ? 'p2' : 'p1';
  const foes = [null, null];
  let room = false, roomStart = null, turn = 0, weather = '', speedKnown = true;
  for (const event of view.events) {
    const [,tag,a='',b='',c=''] = event.split('|');
    const match = /^(p[12])([ab]): /.exec(a);
    const slot = match?.[1] === foe ? (match[2] === 'a' ? 0 : 1) : -1;
    if (tag === 'turn') turn = Number(a);
    if (tag === '-weather') weather = a;
    if (tag === '-fieldstart' && a === 'move: Trick Room') { room = true; roomStart = turn; }
    if (tag === '-fieldend' && a === 'move: Trick Room') room = false;
    if (slot >= 0 && ['switch','drag','replace'].includes(tag)) foes[slot] = dex.species.get(b.split(',')[0]);
    if (slot >= 0 && tag === 'faint') foes[slot] = null;
    if ((['-boost','-unboost','-setboost'].includes(tag) && b === 'spe') ||
        ['detailschange','-formechange','-start','-end','swap','-transform','-status','-item','-enditem','-ability'].includes(tag) ||
        (tag === '-activate' && /swap|quick claw/i.test(b)) ||
        (tag === '-sidestart' && /Tailwind|Pledge/i.test(b)) || /\bpar\b/.test(c)) speedKnown = false;
  }
  const opponents = foes.filter(Boolean).map(mon => ({
    mon, set: view.sheets[foe].find(set => dex.species.get(set.species).baseSpecies === mon.baseSpecies)
  }));
  return { opponents, room, roomStart, turn, weather, speedKnown };
}

function residualKO(member, weather) {
  const {hp, max, status} = health(member);
  if (!max || member.item === 'leftovers' || member.item === 'safetygoggles' || member.ability === 'magicguard') return false;
  const mon = dex.species.get(member.details.split(',')[0]);
  // Sandstorm and burn are deterministic at the end of the current turn if they persist.
  const sand = weather === 'Sandstorm' && !mon.types.some(type => ['Rock','Ground','Steel'].includes(type)) &&
    !['sandrush','sandforce','sandveil','overcoat'].includes(member.ability);
  return hp <= Math.floor(max / 16) && ((status === 'brn' && member.ability !== 'heatproof') || sand);
}

function minimumSpeed(mon, set) {
  if (!set || !stableAbility.has(dex.abilities.get(set.ability).id) || !stableItem.has(dex.items.get(set.item).id)) return null;
  const nature = dex.natures.get(set.nature);
  if (!nature.exists) return null;
  return Math.floor((mon.baseStats.spe + 20) * (nature.plus === 'spe' ? 1.1 : nature.minus === 'spe' ? 0.9 : 1));
}

function changeOne(actions, reference, slot, predicate, view) {
  const fixed = reference.split(', ')[1-slot];
  return actions.find(action => action.split(', ')[1-slot] === fixed && predicate(decode(view, action, slot))) || reference;
}

function hitsIncomingPartner(view, action) {
  for (const slot of [0,1]) {
    const attacker = decode(view, action, slot);
    const partner = decode(view, action, 1-slot);
    if (attacker.move?.target !== 'allAdjacent' || partner.verb !== 'switch') continue;
    const incoming = view.request.side.pokemon[partner.index-1];
    const species = dex.species.get(incoming.details.split(',')[0]);
    // Unknown ability-based immunities receive no safety credit.
    if (dex.getImmunity(attacker.move.type,species.types) &&
        !(attacker.move.type === 'Ground' && incoming.ability === 'levitate')) return true;
  }
  return false;
}

function makeV02(mode, seed) {
  if (!modes.includes(mode)) throw Error('Unknown Board Awareness v0.2 mode');
  const anchor = makePolicy(BASELINE, seed);
  const partner = makeBoardAwareness(seed, ['partner']);
  const denial = makeBoardAwareness(seed, ['denial']);
  if (mode === 'partner') return partner;
  return (view, actions) => {
    const reference = anchor(view, actions);
    // Keep each seeded reference at the same decision index, including preview and forced switches.
    const partnerAction = ['survival','combined','switch-safety'].includes(mode) ? partner(view,actions) : reference;
    const denialAction = ['denial','combined'].includes(mode) ? denial(view,actions) : reference;
    if (!reference || !view.request?.active || view.request.forceSwitch || actions.length < 2) return reference;
    if (mode === 'switch-safety') {
      return hitsIncomingPartner(view,partnerAction) ? reference : partnerAction;
    }
    const state = viewState(view);
    let candidate = reference;
    if (mode === 'survival' || mode === 'combined') {
      candidate = partnerAction;
      if ([0,1].some(slot => shield.has(decode(view,candidate,slot).move?.id) &&
          !shield.has(decode(view,reference,slot).move?.id) &&
          residualKO(view.request.side.pokemon[slot], state.weather))) candidate = reference;
    }
    if (mode === 'denial' || mode === 'combined') {
      const alternative = denialAction;
      // Retain legal priority avoidance. A visible setter alone cannot justify trading away an attack.
      if (candidate === reference && ![0,1].some(slot => decode(view,alternative,slot).move?.id === 'fakeout' &&
          decode(view,reference,slot).move?.id !== 'fakeout')) candidate = alternative;
    }
    if ((mode === 'position' || mode === 'combined') && state.speedKnown && state.opponents.length === 2) {
      const bounds = state.opponents.map(({mon,set}) => minimumSpeed(mon,set));
      if (bounds.some(value => value === null)) return candidate;
      const below = Math.min(...bounds);
      const own = view.request.side.pokemon;
      const liveSlow = member => member.stats?.spe < below && health(member).hp > 0;
      for (let slot = 0; slot < 2; slot++) {
        const next = own[1-slot];
        const actor = own[slot];
        const canSet = view.request.active[slot]?.moves.some(move => move.id === 'trickroom' && !move.disabled);
        const reserveIndex = own.findIndex(member => !member.active && liveSlow(member) && !residualKO(member,state.weather));
        if (!canSet || health(actor).hp / health(actor).max < 0.55) continue;
        if (!state.room && state.roomStart !== null && liveSlow(next)) {
          candidate = changeOne(actions, candidate, slot, command => command.move?.id === 'trickroom', view);
        } else if (state.room && state.turn - state.roomStart < 3 && !liveSlow(next) && reserveIndex >= 0) {
          candidate = changeOne(actions, candidate, 1-slot,
            command => command.verb === 'switch' && command.index === reserveIndex + 1, view);
        }
      }
    }
    return candidate;
  };
}

module.exports = { makeV02, modes };
