'use strict';
// Catalogue bridge for server-side evidence QA. Reuses the same pure tables
// as existing damage/team tests; no second hand-maintained Pokémon database.
const fs=require('node:fs'),path=require('node:path');
function loadCatalogue(){
 const js=fs.readFileSync(path.join(__dirname,'../site/index.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
 const seed=js.match(/const SEED=(\[[^\n]*\]);/)[1];
 function slice(a,b){const x=js.indexOf(a),y=js.indexOf(b,x+1);if(x<0||y<=x)throw Error('Missing catalogue boundary '+a);return js.slice(x,y);}
 const pure=slice('const TYPE_CHART=','const MEGA_ROSTER')+slice('const MEGA_ROSTER','function renderFormControl')+slice('function parseSP','function renderRoleSpreads')+slice('const BASE_STATS=','function renderNatureControl')+slice('const MOVE_NAMES=','const BUILD_STEPS=');
 return new Function("const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');const SEED="+seed+";"+pure+"return {exactForm,forms:FORM_GROUPS.flat(),familyKey,itemForms,availableItems,canonicalItem,preMegaName,abilityOptions,megaAbilities,natureName,learnableMoves,moveInfo,validSP};")();
}
module.exports={loadCatalogue};
