'use strict';
const { createHash } = require('node:crypto');

// Each side gets a private deterministic random stream independent of the battle seed.
function chooser(seed) {
  let counter = 0;
  return values => {
    if (!values.length) return null;
    const bytes = createHash('sha256').update(seed + '/' + counter++).digest();
    return values[Math.floor(bytes.readUInt32BE(0) / 0x100000000 * values.length)];
  };
}
const support = new Set(['protect', 'trickroom', 'tailwind', 'willowisp']);
function actionScore(action, observation) {
  return action.split(', ').reduce((score, part, index) => {
    if (!part.startsWith('move ')) return score;
    const [, slot, target] = part.split(' ');
    const move = observation.request.active[index].moves[Number(slot) - 1];
    if (Number(target) < 0) return score - 5;
    if (support.has(move.id)) return score;
    return score + 2 + Number(part.includes(' mega'));
  }, 0);
}
function makePolicy(name, seed) {
  if (/^(control|pressure)-v[123]$/.test(name)) {
    const [style,version]=name.split('-');
    return require('./tactical-policy.cjs').makePlayer(seed, style, version);
  }
  const choose = chooser(seed);
  if (name === 'random-legal-v1') return (_observation, actions) => choose(actions);
  if (name !== 'attack-first-v1') throw new Error('Unknown policy');
  return (observation, actions) => {
    if (!observation.request?.active || !actions.length) return choose(actions);
    const scores = actions.map(action => actionScore(action, observation));
    const max = Math.max(...scores);
    return choose(actions.filter((_, i) => scores[i] === max));
  };
}
module.exports = { makePolicy };
