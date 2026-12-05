'use strict';
const { createHash } = require('node:crypto');

const digest = value => createHash('sha256').update(value).digest('hex');
function rng(key) {
  let index = 0;
  return () => parseInt(digest(key + '/' + index++).slice(0, 8), 16) / 2 ** 32;
}
// Mulberry32 for the v2 pilots. The mechanics RNG remains Showdown's seeded PRNG.
function pilotRng(key) {
  let state = parseInt(digest(key).slice(0, 8), 16);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let bits = Math.imul(state ^ state >>> 15, 1 | state);
    bits ^= bits + Math.imul(bits ^ bits >>> 7, 61 | bits);
    return ((bits ^ bits >>> 14) >>> 0) / 4294967296;
  };
}
module.exports = { digest, rng, pilotRng };
