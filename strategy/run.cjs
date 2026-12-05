'use strict';
// Same catalogue extraction used by the existing regression suite.
const fs=require('node:fs'),path=require('node:path');
function catalogue(){
 const js=fs.readFileSync(path.join(__dirname,'../site/index.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
 const seed=js.match(/const SEED=(\[[^\n]*\]);/)[1];
 function slice(a,b){const x=js.indexOf(a),y=js.indexOf(b,x+1);if(x<0||y<=x)throw Error('Missing catalogue boundary '+a);return js.slice(x,y);}
 const pure=slice('const TYPE_CHART=','const MEGA_ROSTER')+slice('const MEGA_ROSTER','function renderFormControl')+slice('function parseSP','function renderRoleSpreads')+slice('const BASE_STATS=','function renderNatureControl')+slice('const MOVE_NAMES=','const BUILD_STEPS=');
 return new Function("const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');const SEED="+seed+";"+pure+"return {form:exactForm,learn:learnableMoves,move:moveInfo,items:availableItems,abilities:abilityOptions,mega:megaAbilities,parse:parseSP,valid:validSP,nature:natureName,stats:calculatedStats,family:familyKey};")();
}
module.exports={catalogue};
if(require.main===module){
 const input=process.argv[2];if(!input)throw Error('Usage: node strategy/run.cjs exported-team.json');
 const d=JSON.parse(fs.readFileSync(input,'utf8'));
 if(d.regulation!=='M-D'||!Array.isArray(d.team)||d.team.length!==6)throw Error('Expected an M-D MetaLab team export');
 console.log(JSON.stringify(require('./reasoning.cjs').analyseStrategy(d.team,catalogue(),d.format),null,2));
}
