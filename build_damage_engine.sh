#!/usr/bin/env bash
set -euo pipefail
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
npm install --prefix "$tmp" --ignore-scripts --no-audit --no-fund @smogon/calc@0.12.0
pkg="$tmp/node_modules/@smogon/calc"
mkdir -p site/vendor
cp "$pkg/dist/data/production.min.js" site/vendor/calc-data.js
cp "$pkg/dist/production.min.js" site/vendor/calc-engine.js
cp third_party/calc-LICENSE.txt site/vendor/calc-LICENSE.txt
node --check site/damage-lab.js
node <<'NODE'
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const context=vm.createContext({});context.window=context;
for(const file of ['calc-data.js','calc-engine.js'])vm.runInContext(fs.readFileSync('site/vendor/'+file,'utf8'),context,{filename:file});
const c=context.calc,g=c.Generations.get(0);
assert.equal(g.num,0);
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
