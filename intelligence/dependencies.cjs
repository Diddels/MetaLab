'use strict';
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const pins = require('./pins.json');

const deps = path.join(__dirname, '.deps');
function verifiedRoot(name) {
  const root = path.join(deps, name);
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  if (git('rev-parse', 'HEAD') !== pins[name].revision || git('status', '--porcelain', '--untracked-files=no')) {
    throw new Error('Unexpected or modified source for ' + name + '. See npm run setup.');
  }
  return root;
}
module.exports = { deps, verifiedRoot, pins };
