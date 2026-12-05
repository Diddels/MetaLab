'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { scenario, teams, turn } = require('./scenario.cjs');
const { kingambitRole } = require('../kingambit-role.cjs');
const { compareBuilds, searchTeam, createTeamSpace, makePolicy } = require('../index.cjs');
const { preferCandidate } = require('../team-evaluation.cjs');
const { pool } = require('../top20/pool.cjs');
const role = kingambitRole();

test('Kingambit Chople rolls match the independent calculator in complete legal battle positions', () => {
  const subject = role.chosen.set;
  assert.deepEqual(subject.evs, {hp:14,atk:21,def:31,spa:0,spd:0,spe:0});
  assert.equal(role.chosen.stats.hp,189);
  const roster = teams();
  roster.p2[0] = subject;
  roster.p1[3] = {species:'Arcanine',nature:'Timid',item:'',ability:'Flash Fire',
    moves:['Howl','Protect'], evs:{hp:32,spe:32,spd:2},level:50};
  for(const entry of role.chosen.hits) {
    roster.p1[2].nature = entry.nature;
    const losses=new Set();
    for(let i=0;i<128;i++) {
      const match=scenario('3412','1432',roster,'gen5,'+i.toString(16).padStart(16,'0'));
      if(entry.stage) {
        const boost=turn(match,'move 4, move 1','move 4, move 4');
        assert.ok(boost.some(line=>line.startsWith('|-boost|p1a: Sneasler|atk|1')));
      }
      const log=turn(match,'move 1 1, move 2','move 2 2, move 4','p2');
      assert.ok(log.some(s=>s.startsWith('|-enditem|p2a: Kingambit|Chople Berry')));
      const hit=log.find(s=>s.startsWith('|-damage|p2a: Kingambit|'));
      const loss=189 - parseInt(hit.split('|')[3],10);
      if(!log.some(s=>s.startsWith('|-crit|p2a: Kingambit'))) losses.add(loss);
    }
    assert.equal(Math.min(...losses),Math.min(189,entry.min));
    assert.equal(Math.max(...losses),Math.min(189,entry.max));
  }
  assert.equal(role.maximumPhysicalBulk.hits.find(h=>h.nature==='Adamant' && h.stage===1).survive,0);
});

test('Chople Kingambit moves before a faster attacker under Trick Room and uses priority outside it', () => {
  const roster=teams();
  roster.p1[0]=role.chosen.set;
  roster.p2[0]=structuredClone(roster.p1[1]);
  roster.p2[0].moves[3]='Swords Dance';
  const position=()=>scenario('1623','1432',roster);
  const go=(m,command)=>turn(m,command,'move 2 2, move 4').filter(s=>s.startsWith('|move|')).join('\n');
  const normal=go(position(),'move 2 2, move 4');
  assert.match(normal,/p2a: Garchomp\|Dragon Claw.*[\s\S]*p1a: Kingambit\|Iron Head/);
  const trick=position();
  turn(trick,'move 4, move 1','move 4, move 4');
  assert.match(go(trick,'move 2 2, move 4'),/p1a: Kingambit\|Iron Head.*[\s\S]*p2a: Garchomp\|Dragon Claw/);
  assert.match(go(position(),'move 3 1, move 4'),/p1a: Kingambit\|Sucker Punch.*[\s\S]*p2a: Garchomp\|Dragon Claw/);
  const waiting=turn(position(),'move 3 1, move 4','move 4, move 4');
  assert.ok(waiting.some(line=>line.startsWith('|-fail|p1a: Kingambit')));
});

test('fixed v2 pilot can choose its partner action during a required recharge',()=>{
  const roster=teams();
  roster.p2[3].moves[0]='Hyper Beam';
  const match=scenario('5612','4312',roster);
  turn(match,'move 3 1, move 4','move 1 1, move 4');
  const view=match.observe('p2'), legal=match.legalActions('p2');
  assert.equal(view.request.active[0].moves[0].id,'recharge');
  const act=makePolicy('control-v2','regression')(view,legal);
  assert.ok(legal.includes(act));
  match.step({p1:match.legalActions('p1')[0],p2:act});
});

test('v2 respects opposing active Mega Gengar trapping',()=>{
  const roster=teams();
  roster.p2[2].item='Gengarite';
  const match=scenario('5623','3421',roster);
  turn(match,'move 4, move 4','move 4 mega, move 4');
  const view=match.observe('p1'), legal=match.legalActions('p1');
  assert.ok(view.events.some(line=>line.startsWith('|-mega|p2a: Gengar')));
  for(const style of ['pressure-v2','control-v2']) {
    const policy=makePolicy(style,'trap-test');
    const choice=policy(view,legal);
    assert.ok(legal.includes(choice));
    assert.ok(!choice.includes('switch'));
  }
});

test('search preserves its inputs, separates evaluation and retains a tied incumbent',()=>{
  const [base,train,hold]=createTeamSpace(pool).makeField(3,'research/unit');
  const original=structuredClone(base);
  const config={profiles:pool,startingTeam:base,training:[train],holdout:[hold],rounds:['points'],key:'unit/search',pairs:1,holdoutPairs:1};
  const trial=searchTeam(config);
  assert.deepEqual(base,original);
  assert.equal(trial.trials[0].result.changes.length,1);
  assert.deepEqual(trial.evaluation.opponents,[hold]);
  assert.throws(()=>searchTeam({...config,holdout:[train]}),/Overlapping/);
  assert.throws(()=>searchTeam({...config,key:undefined}),/namespace/);
  const tied={W:1,L:1,D:0,failed:0};
  assert.equal(preferCandidate(tied,tied),false);
  assert.throws(()=>preferCandidate(tied,{...tied,failed:1}),/complete/);
  const equal=compareBuilds({baseline:base,candidate:base,opponents:[hold],pairs:2,key:'paired'});
  assert.equal(equal.delta,0);
  assert.deepEqual(equal.series[0].before,equal.series[0].after);
});
