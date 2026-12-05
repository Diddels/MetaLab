'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { deps, pins, verifiedRoot } = require('./dependencies.cjs');
const run = (cwd, bin, ...args) => execFileSync(bin, args, { cwd, stdio: 'inherit' });

for (const [name, pin] of Object.entries(pins)) {
  const dir = path.join(deps, name);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(path.join(dir, '.git'))) run(dir, 'git', 'init', '--quiet');
  const head = require('node:child_process').spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: dir });
  if (head.status !== 0) {
    run(dir, 'git', 'fetch', '--depth=1', '--no-tags', pin.url, pin.revision);
    run(dir, 'git', 'checkout', '--quiet', '--detach', 'FETCH_HEAD');
  }
  verifiedRoot(name);
}
const engine = verifiedRoot('showdown');
run(engine, process.execPath, process.env.npm_execpath, 'ci', '--omit=dev', '--ignore-scripts', '--no-fund', '--no-audit');
run(engine, process.execPath, 'build');
// The comparator uses only its own Champions data and damage logic. The shared tool is a compiler.
const calc = verifiedRoot('calc');
require(path.join(engine, 'node_modules/esbuild')).buildSync({
  entryPoints: [path.join(calc, 'calc/src/adaptable.ts'), path.join(calc, 'calc/src/data/index.ts')],
  outdir: path.join(deps, 'reference'), bundle: true, platform: 'node', format: 'cjs',
});
