'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { start, register } = require('../scouting-v02-runner.cjs');
const { makeV02 } = require('../board-awareness-v02.cjs');
const { makeBoardAwareness } = require('../board-awareness.cjs');
const { makePolicy } = require('../policies.cjs');
const { position } = require('../scouting-fixtures.cjs');

test('new frozen checkpoints exercise a pivot into room and a second Trick Room in both seats', () => {
  for (const id of ['POSITION','RESET']) for (const swap of [false,true]) {
    const fixture={id,variation:0,swap,key:'diagnostic/a',opponent:'control-v3'};
    const {match,a,b}=start(fixture);
    const view=match.observe(a), actions=match.legalActions(a);
    const base=makePolicy('control-v3',fixture.key+'/tested')(view,actions);
    const choice=makeV02('position',fixture.key+'/tested')(view,actions);
    assert.ok(actions.includes(choice));
    assert.notEqual(choice,base);
    if(id==='POSITION') assert.match(choice, /switch 3/);
    else {
      assert.match(choice, /^move 1,/);
      match.step({[a]:choice,[b]:'move 4, move 4'});
      assert.equal(match.observe(a).events.filter(line=>line.startsWith('|-fieldstart|move: Trick Room')).length,2);
    }
  }
});

test('residual survival guard preserves the Liquidation option in the sand regression', () => {
  const key='scouting-v01/heldout/6';
  const {match,a,b}=position({id:'ROLE-01',heldOut:true,seedKey:key});
  const reference=makePolicy('control-v3',key+'/tested');
  const opponent=makePolicy('control-v3',key+'/opponent');
  const v1=makeBoardAwareness(key+'/tested',['partner']);
  const v2=makeV02('survival',key+'/tested');
  const choose=(p,s)=>p(match.observe(s),match.legalActions(s));
  const first=choose(reference,a);
  assert.equal(choose(v1,a),first);
  assert.equal(choose(v2,a),first);
  match.step({[a]:first,[b]:choose(opponent,b)});
  if (!match.legalActions(a).length) {
    assert.equal(choose(reference,a),null);
    assert.equal(choose(v1,a),null);
    assert.equal(choose(v2,a),null);
    match.step({[a]:null,[b]:choose(opponent,b)});
  }
  assert.match(choose(v1,a),/^move 4,/);
  assert.match(choose(v2,a),/^move 1 1,/);
});

test('a visible setter alone cannot replace a damaging opening with Fake Out', () => {
  const key='scouting-v01/heldout/18';
  const {match,a}=position({id:'TGT-01',heldOut:true,seedKey:key});
  const view=match.observe(a), actions=match.legalActions(a);
  assert.match(makeBoardAwareness(key+'/tested',['denial'])(view,actions),/^move 1 1,/);
  assert.match(makeV02('denial',key+'/tested')(view,actions),/^move 2 1,/);
});

test('registration captures a complete seat-swapped composition-disjoint panel', () => {
  const frozen=register();
  assert.equal(frozen.plan.length,500);
  assert.equal(new Set(frozen.plan.map(x=>x.key)).size,250);
});

test('switch safety scores the incoming partner against the chosen spread attack', () => {
  const spec={id:'POSITION',variation:0,swap:false,key:'scouting-v02/panel-a-aligned/6',opponent:'control-v3'};
  const {match,a}=start(spec), view=match.observe(a), actions=match.legalActions(a);
  assert.equal(makeV02('partner',spec.key+'/tested')(view,actions),'switch 3, move 1');
  assert.equal(makeV02('switch-safety',spec.key+'/tested')(view,actions),'move 2 1, move 1');
});
