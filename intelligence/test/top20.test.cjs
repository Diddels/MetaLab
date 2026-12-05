'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pool, makeField, mutate, signature, profile } = require('../top20/pool.cjs');
const { runJob } = require('../top20/battle.cjs');
const { validateTeam } = require('../engine.cjs');
const { mega } = require('../top20/player.cjs');

test('search pool resolves to the 20 watchlist groups and their listed forms', () => {
  const page = fs.readFileSync(path.join(__dirname,'../../site/index.html'),'utf8');
  const rows = JSON.parse(page.match(/const SEED=(\[.*?\]);/)[1]);
  const source = rows.filter(s => s.position <= 20).map(s => s.name);
  const forms = pool.map(p => mega({species:p.species,item:p.items[0]}).name);
  assert.deepEqual(forms,source);
  const groups = new Set(pool.map(p=>p.species));
  assert.equal(groups.size,20);
});

test('each field covers the watchlist, and mutations preserve set and team restrictions', () => {
  const twelve = makeField(12,'test/initial');
  const signatures = new Set(twelve.map(signature));
  assert.equal(signatures.size,12);
  assert.equal(new Set(twelve.flat().map(s=>s.species)).size,20);
  assert.deepEqual(twelve,makeField(12,'test/initial'));
  for (const [i,t] of twelve.entries()) {
    const original = JSON.stringify(t);
    for (const kind of ['item','nature','points','member','joint']) {
      const trial = mutate(t,kind,'test/'+i+'/'+kind,signatures);
      assert.deepEqual(validateTeam(trial),[]);
      assert.notDeepEqual(t,trial);
      for (const s of trial) {
        assert.ok(profile(s));
        assert.equal(Object.values(s.evs).reduce((a,b)=>a+b),66);
      }
      if (kind==='member' || kind==='joint') assert.ok(!signatures.has(signature(trial)));
      else assert.equal(signature(t),signature(trial));
    }
    assert.equal(JSON.stringify(t),original);
  }
});

test('frozen pilots produce reproducible seat-swapped complete games and four-member selections', () => {
  const [a,b]=makeField(2,'test/pilots');
  const job={a,b,key:'test/game',pairs:2};
  const games=runJob(job);
  assert.deepEqual(runJob(job),games);
  assert.equal(games.length,4);
  for (const g of games) {
    assert.ok(['W','L','D'].includes(g.outcome),g.error);
    assert.ok(g.turns>0);
    for (const selection of g.brought) {
      assert.match(selection,/^[1-6]{4}$/);
      assert.equal(new Set(selection).size,4);
    }
  }
  assert.deepEqual(games.map(g=>g.swap),[false,true,false,true]);
});
