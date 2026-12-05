#!/usr/bin/env bash
set -euo pipefail
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# The published 0.12.0 bundle predates the new Champions held items.
# Build a fixed upstream revision using both upstream lockfiles.
revision=70dfff311e16ec61a71c6d1cbf315b5e7cfb1a8b
upstream="$tmp/damage-calc"
git init -q "$upstream"
git -C "$upstream" fetch --no-tags --depth=1 https://github.com/smogon/damage-calc.git "$revision"
git -C "$upstream" checkout --quiet --detach FETCH_HEAD
test "$(git -C "$upstream" rev-parse HEAD)" = "$revision"
npm ci --prefix "$upstream" --include=dev --include=optional --ignore-scripts --no-audit --no-fund
pkg="$upstream/calc"
npm ci --prefix "$pkg" --include=dev --ignore-scripts --no-audit --no-fund
npm run --prefix "$pkg" build
echo "Champions engine revision: $revision"
mkdir -p site/vendor
cp "$pkg/dist/data/production.min.js" site/vendor/calc-data.js
cp "$pkg/dist/production.min.js" site/vendor/calc-engine.js
cp third_party/calc-LICENSE.txt site/vendor/calc-LICENSE.txt
node --check site/mechanics.js
node --check site/damage-lab.js
node <<'NODE'
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const context=vm.createContext({});context.window=context;
for(const file of ['calc-data.js','calc-engine.js'])vm.runInContext(fs.readFileSync('site/vendor/'+file,'utf8'),context,{filename:file});
const c=context.calc,g=c.Generations.get(0);
assert.equal(g.num,0);
for(const item of ['Choice Band','Choice Specs','Choice Scarf','Assault Vest']) {
  assert.ok(g.items.get(c.toID(item)), 'Champions engine missing '+item);
}
const p=new c.Pokemon(g,'Sneasler',{level:50,nature:'Jolly',evs:{hp:2,atk:32,spe:32},ability:'Unburden'});
assert.equal(p.rawStats.hp,157);assert.equal(p.rawStats.atk,182);assert.equal(p.rawStats.spe,189);
const r=new c.Pokemon(g,'Rillaboom',{level:50,nature:'Adamant',evs:{atk:32},ability:'Grassy Surge'});
const m=new c.Move(g,'High Horsepower');
const f=new c.Field({gameType:'Doubles'});
const plain=c.calculate(g,r,p,m,f);
const berry=new c.Pokemon(g,'Sneasler',{level:50,nature:'Jolly',evs:{hp:2,atk:32,spe:32},ability:'Unburden',item:'Shuca Berry'});
const reduced=c.calculate(g,r,berry,m,f);
const [a,b]=plain.range(),[x,y]=reduced.range();
assert.ok(a>0&&b>=a&&x<a&&y<b);
console.log('Champions browser bundle smoke test passed: High Horsepower',a,b,'vs Shuca',x,y);
NODE

node tests/damage-lab.test.cjs
