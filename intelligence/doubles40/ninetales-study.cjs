'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { collect,buildField } = require('./field.cjs');
const { ninetalesMoves } = require('./ninetales.cjs');
const { order,teams } = require('../fixtures/doubles40-league.json');
const { simulateGame } = require('../battle-runner.cjs');
const { validateTeam } = require('../engine.cjs');
const { digest } = require('../seeds.cjs');
const { tally } = require('../team-evaluation.cjs');

async function run() {
  await collect();
  const field=buildField(), original=teams[order[8]], builds={original};
  for(const [item,moves] of Object.entries(ninetalesMoves)) {
    const team=structuredClone(original);
    Object.assign(team.find(s=>s.species==='Ninetales-Alola'),{item,moves});
    builds[item]=team;
  }
  for(const team of Object.values(builds)) {
    const errors=validateTeam(team);
    if(errors.length) throw Error(errors.join(' / '));
  }
  const games=[], summary=[];
  for(const version of ['v2','v3']) for(const [build,team] of Object.entries(builds)) {
    const start=games.length;
    for(const [i,sheet] of field.evaluation.entries()) for(const model of ['fast','bulk']) for(let pair=0;pair<21;pair++) {
      const key='metalab/ninetales/role/v1/'+i+'/'+model+'/'+pair;
      const style=(pair+i)%2?'pressure':'control', seed='gen5,'+digest(key+'/mechanics').slice(0,16);
      for(const swap of [false,true]) {
        const a=swap?'p2':'p1', b=swap?'p1':'p2';
        const game=simulateGame({teams:{[a]:team,[b]:sheet[model]},seed,
          policies:{[a]:style+'-'+version,[b]:style+'-v2'},policySeeds:{[a]:key+'/A',[b]:key+'/B'}});
        const events=game.events[a];
        const moveCount=move=>events.filter(line=>line.startsWith('|move|'+a)&&line.split('|')[3]===move).length;
        games.push({build,version,i,model,key,swap,style,outcome:game.winner===null?'D':game.winner===a?'W':'L',
          turns:game.turns,brought:game.brought[a],veil:moveCount('Aurora Veil'),encore:moveCount('Encore'),
          veilStarts:events.filter(line=>line.startsWith('|-sidestart|'+a)&&line.endsWith('|move: Aurora Veil')).length,
          trace:digest(JSON.stringify([game.snapshot,events,game.events[b]]))});
      }
    }
    const rows=games.slice(start);
    summary.push({build,version,...tally(rows),veil:rows.reduce((n,r)=>n+r.veilStarts,0),encoreAttempts:rows.reduce((n,r)=>n+r.encore,0)});
    console.log(JSON.stringify(summary.at(-1)));
  }
  const out=path.join(__dirname,'../local-results');
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'ninetales-roles.json.gz'),gzipSync(JSON.stringify({builds,summary,source:field.metadata,games})));
}
if(require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
