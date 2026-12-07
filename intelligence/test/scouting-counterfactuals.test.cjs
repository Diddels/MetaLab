'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createBattle, restore, validateTeam } = require('../engine.cjs');
const { ids,fixtures,position,interventions } = require('../scouting-fixtures.cjs');
const { makeBoardAwareness,BASELINE,FEATURES } = require('../board-awareness.cjs');
const { makePolicy } = require('../policies.cjs');
const { attempt,plan,manifest } = require('../scouting-runner.cjs');
const open = (id, variation=0) => position({id,variation,seedKey:'verify'});
function act(f, first, second) {
  const start=f.match.observe(f.a).events.length;
  assert.ok(f.match.legalActions(f.a).includes(first),first);
  assert.ok(f.match.legalActions(f.b).includes(second),second);
  f.step(first,second);
  return f.match.observe(f.a).events.slice(start);
}
function precedes(lines,a,b) {
  const first=lines.findIndex(line=>a.test(line));
  const second=lines.findIndex(line=>b.test(line));
  assert.ok(first>=0 && second>first,lines.join('\n'));
}

test('all seven scenario registrations and held-out variants are legal and restore exactly',()=>{
  for(const id of ids) for(const variation of [0,1]) for(const heldOut of [false,true]) for(const swap of [false,true]){
    const f=position({id,variation,heldOut,swap,seedKey:'verify'});
    const saved=f.match.serialize();
    assert.equal(restore(saved).serialize(),saved);
    assert.deepEqual(validateTeam(fixtures(id,variation,heldOut).left),[]);
    assert.deepEqual(validateTeam(fixtures(id,variation,heldOut).right),[]);
  }
  assert.equal(plan('combined').length,500);
  assert.equal(plan('holdout').length,500);
  assert.notEqual(manifest().planDigests.combined,manifest().planDigests.holdout);
});

test('TR-01 exposes the Armor Tail gate and the U-turn entry path before Trick Room',()=>{
  const denied=act(open('TR-01'),interventions['TR-01'].arms.deny,interventions['TR-01'].replies.room);
  assert.ok(!denied.some(line=>line.startsWith('|-fieldstart|move: Trick Room')));
  const priority=act(open('TR-01'),interventions['TR-01'].arms.priority,interventions['TR-01'].replies.room);
  assert.match(priority.join('\n'),/Armor Tail/);
  const pivot=open('TR-01');
  const log=act(pivot,interventions['TR-01'].arms['allow-pivot'],interventions['TR-01'].replies.room);
  const replacement=pivot.match.legalActions(pivot.b).find(action=>action.split(', ').includes('switch 3'));
  if(replacement) {
    const start=pivot.match.observe(pivot.a).events.length;
    pivot.step(null,replacement);
    log.push(...pivot.match.observe(pivot.a).events.slice(start));
  }
  precedes(log,/move.*U-turn/,/switch.*Camerupt/);
  precedes(log,/switch.*Camerupt/,/fieldstart.*Trick Room/);
});

test('TR-02 expires the first room and permits a second with Primarina present and Camerupt absent',()=>{
  const reset=open('TR-02');
  assert.match(reset.match.observe(reset.a).events.join('\n'),/fieldend.*Trick Room/);
  const log=act(reset,interventions['TR-02'].arms.preserve,interventions['TR-02'].replies.reset);
  precedes(log,/move.*Primarina.*Hyper Voice/,/fieldstart.*Trick Room/);
  assert.ok(!reset.match.observe(reset.a).sheets[reset.b].some(p=>p.species==='Camerupt'));
  const denied=act(open('TR-02'),interventions['TR-02'].arms.deny,interventions['TR-02'].replies.reset);
  assert.ok(!denied.some(line=>line.startsWith('|-fieldstart|move: Trick Room')));
});

test('SPD-01 tracks Tailwind and Electroweb before and after the screen in legal joint branches',()=>{
  for(const variation of [0,1]){
    const f=open('SPD-01',variation), variants=interventions['SPD-01'];
    const log=act(f,variants.arms.veil,variants.replies.tailwind);
    precedes(log,/sidestart.*Tailwind/,/move.*Muddy Water/);
    precedes(log,/move.*Muddy Water/,/sidestart.*Aurora Veil/);
    const protect=act(open('SPD-01',variation),variants.arms.protect,variants.replies.tailwind);
    precedes(protect,/singleturn.*Froslass.*Protect/,/move.*Muddy Water/);
    assert.match(protect.join('\n'),/move.*Regieleki.*Electroweb|faint.*Regieleki/);
    const attack=act(open('SPD-01',variation),variants.arms.attack,variants.replies.attack);
    assert.match(attack.join('\n'),/move.*Regieleki.*Thunderbolt/);
  }
});

test('SPD-02 reproduces the 128-start-per-arm critical and noncritical damage report',()=>{
  const fixture=fixtures('SPD-02');
  const rows={veil:[],control:[]};
  for(let i=0;i<128;i++) for(const [arm,choice] of Object.entries(interventions['SPD-02'].arms)){
    const match=createBattle({teams:{p1:fixture.left,p2:fixture.right},seed:'gen5,'+i.toString(16).padStart(16,'0')});
    match.step({p1:'team '+fixture.preview[0],p2:'team '+fixture.preview[1]});
    const log=act({match,a:'p1',b:'p2',step:(p1,p2)=>match.step({p1,p2})},choice,interventions['SPD-02'].replies.hit);
    const damage=log.find(line=>line.startsWith('|-damage|p1a: Froslass')).split('|')[3];
    if(arm==='veil') precedes(log,/sidestart.*Aurora Veil/,/move.*Moonblast/);
    rows[arm].push({critical:log.some(line=>line.startsWith('|-crit|p1a: Froslass')),
      loss:damage==='0 fnt'?177:177-Number(damage.split('/')[0])});
  }
  for(const [arm,min,max] of [['veil',90,106],['control',135,159]]){
    const hits=rows[arm].filter(row=>!row.critical).map(row=>row.loss);
    assert.equal(hits.length,122);
    assert.deepEqual([Math.min(...hits),Math.max(...hits)],[min,max]);
    assert.deepEqual(rows[arm].filter(row=>row.critical).map(row=>row.loss),Array(6).fill(177));
  }
});

test('TGT-01 distinguishes Fake Out on a protecting partner from denial of the setter',()=>{
  const {arms,replies}=interventions['TGT-01'];
  const blocked=act(open('TGT-01'),arms.partner,replies.protect);
  precedes(blocked,/activate.*Charizard.*Protect/,/sidestart.*Tailwind/);
  const denied=act(open('TGT-01'),arms.setter,replies.attack);
  assert.match(denied.join('\n'),/cant.*Whimsicott.*flinch/);
  assert.match(denied.join('\n'),/damage.*Espathra|miss.*Espathra/);
  assert.ok(!denied.some(line=>line.startsWith('|-sidestart|')&&line.includes('Tailwind')));
});

test('TGT-02 captures Normal immunity, actual terrain at priority resolution and spread bypassing Follow Me',()=>{
  const f=open('TGT-02'), {arms,replies}=interventions['TGT-02'];
  const first=act(f,arms.slot,replies.switch);
  precedes(first,/switch.*Indeedee/,/immune.*Indeedee/);
  const grass=act(f,'move 4, switch 3','move 4, move 4');
  assert.match(grass.join('\n'),/fieldstart.*Grassy Terrain/);
  // Use Rillaboom's first actionable turn after its entry above.
  const spread=act(f,'move 2, move 1 2','move 1, move 1 1');
  precedes(spread,/move.*Fake Out.*Sneasler/,/move.*Follow Me/);
  assert.match(spread.join('\n'),/move.*Make It Rain.*\[spread\]/);
  assert.match(spread.join('\n'),/damage.*Indeedee/);
  assert.match(spread.join('\n'),/damage.*Sneasler/);
});

test('ROLE-01 measures Last Respects before and after one ally faint and compares Aqua Jet priority',()=>{
  const early=act(open('ROLE-01'),interventions['ROLE-01'].arms.respects,'move 4, move 4');
  // Heatran must receive the attack for the two power cases.
  assert.match(early.join('\n'),/activate.*Heatran.*Protect/);
  const first=act(open('ROLE-01'),interventions['ROLE-01'].arms.respects,interventions['ROLE-01'].replies.stay);
  const later=act(open('ROLE-01',1),'move 4, move 2 1','move 1 1, move 1 1');
  const loss=lines=>100-Number(lines.find(line=>line.startsWith('|-damage|p2a: Heatran')).split('|')[3].split('/')[0]);
  assert.ok(loss(later)>loss(first));
  const jet=act(open('ROLE-01'),interventions['ROLE-01'].arms.jet,interventions['ROLE-01'].replies.stay);
  precedes(jet,/move.*Basculegion.*Aqua Jet/,/move.*Gengar/);
});

test('policy consumes only its side observation, uses legal actions and an empty ablation reproduces control-v3',()=>{
  for(const id of ids){
    const f=open(id), view=f.match.observe(f.a), legal=f.match.legalActions(f.a);
    assert.ok(!Object.hasOwn(view,'config')&&!Object.hasOwn(view,'seed'));
    assert.ok(view.sheets[f.b].every(mon=>!Object.hasOwn(mon,'evs')));
    const original=JSON.stringify(view);
    assert.ok(legal.includes(makeBoardAwareness('feature-test',FEATURES)(view,legal)));
    assert.equal(makeBoardAwareness('feature-test',[])(view,legal),makePolicy(BASELINE,'feature-test')(view,legal));
    assert.equal(JSON.stringify(view),original);
  }
  const spec=plan('baseline-repeat')[0];
  const result=attempt(spec);
  assert.ok(['W','L','D'].includes(result.baseline.outcome));
  assert.deepEqual(result.baseline,result.candidate);
});
