'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { teams } = require('./scenario.cjs');
const { FORMAT } = require('../engine.cjs');
const { digest } = require('../seeds.cjs');
const { packageRoster } = require('../team-intelligence-v01.cjs');
const { preparePanel } = require('../md-panel-intake.cjs');
const { previewActions } = require('../team-preview-v01.cjs');

test('complete scouting sets keep ability, item, moves, nature and Stat Point allocation together', () => {
  const order=['hp','atk','def','spa','spd','spe'];
  const roster=teams().p1;
  const data={sets:roster.map(s=>({...s,points:order.map(stat=>s.evs[stat]??0)}))};
  const result=packageRoster(data,order);
  for (let i=0;i<roster.length;i++) {
    const { evs, ...rest }=roster[i];
    assert.deepEqual(result[i],{...rest,evs:Object.fromEntries(order.map(stat=>[stat,evs[stat]??0]))});
  }
  data.sets[0].points[0]=null;
  assert.throws(()=>packageRoster(data,order),/complete verified set/);
});

test('panel intake rejects disputed, unauthorized, mis-hashed and overlapping records', () => {
  const bytes=Buffer.from(JSON.stringify([{ seriesId:'synthetic-series',team:teams().p1,
    statPointStatus:'declared-model',statPointBasis:'synthetic regression fixture' }]));
  const event={id:'synthetic-event',format:FORMAT,openSheets:true,bestOf:3,sha256:digest(bytes),
    regulationEvidence:'https://example.test/event',permission:{scope:'private-research-evaluation',confirmed:true,receipt:'synthetic fixture'}};
  const manifest={schemaVersion:1,format:FORMAT,events:[event]};
  const sources=new Map([[event.id,bytes]]);
  assert.equal(preparePanel(manifest,sources,[]).panel.length,1);
  assert.throws(()=>preparePanel(manifest,sources,[teams().p1]),/overlapping composition/);
  assert.throws(()=>preparePanel(manifest,new Map([[event.id,Buffer.from('[]')]]),[]),/digest mismatch/);
  const unauthorized={...event,permission:{confirmed:false}};
  assert.throws(()=>preparePanel({...manifest,events:[unauthorized]},sources,[]),/source permission/);
  const indigo={...event,id:'6b0ae445ada8eea1c94d4ca6'};
  assert.throws(()=>preparePanel({...manifest,events:[indigo]},sources,[]),/Disputed/);
});

test('preview plans permit legal lead and reserve permutations while preserving the roles', () => {
  const legal=['team 1234','team 2134','team 2143','team 1324','team 4532','team 5432'];
  assert.deepEqual(previewActions([{selection:'1234'},{selection:'4532'}],legal),
    ['team 1234','team 2134','team 2143','team 4532','team 5432']);
  assert.throws(()=>previewActions([{selection:'1123'}],legal),/Invalid bring-four plan/);
});
