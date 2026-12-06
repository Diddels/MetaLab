'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {teams} = require('./teams.cjs');
const {createBattle,restore} = require('./engine.cjs');
const {finishGame} = require('./battle-runner.cjs');
const {digest} = require('./seeds.cjs');
const {tally} = require('./team-evaluation.cjs');

function position(seed) {
  const match=createBattle({teams:teams(),seed});
  match.step({p1:'team 2356',p2:'team 2415'});
  match.step({p1:'move 4, move 4',p2:'move 3, move 4'});
  for(let turn=2;turn<=3;turn++) match.step({p1:'switch 3, switch 4',p2:'switch 3, switch 4'});
  return match;
}
const alternatives={protect:'move 4, move 4',attack:'move 2 1, move 1 2'};
const responses={attack:'move 2 2, move 1 1',pivot:'switch 3, move 4'};

function run(){
  const rows=[];
  for(let i=0;i<128;i++) {
    const key='metalab/tailwind-end/v1/'+i, seed='gen5,'+digest(key).slice(0,16);
    const snapshot=position(seed).serialize();
    for(const [response,p2] of Object.entries(responses)) for(const [branch,p1] of Object.entries(alternatives)) {
      const match=restore(snapshot);
      match.step({p1,p2});
      const style=i%2?'control-v2':'pressure-v2';
      const game=finishGame(match,{policies:{p1:style,p2:style},policySeeds:{p1:key+'/A',p2:key+'/B'}});
      rows.push({key,seed,style,branch,response,outcome:game.winner===null?'D':game.winner==='p1'?'W':'L',
        trace:digest(JSON.stringify([game.snapshot,game.events.p1,game.events.p2]))});
    }
  }
  const scores={};
  for(const response of Object.keys(responses)) for(const branch of Object.keys(alternatives)) {
    scores[response+'/'+branch]=tally(rows.filter(r=>r.branch===branch && r.response===response));
  }
  const out=path.join(__dirname,'local-results');
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'tailwind-end.json'),JSON.stringify({alternatives,responses,scores,rows}));
  console.log(scores);
}
if(require.main===module) run();
module.exports={position,alternatives,responses};
