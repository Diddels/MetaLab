'use strict';
// Local durable, append-only snapshot archive. Never writes to the site or
// uploads provider data. Supply a persistent directory outside the checkout.
const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const {loadFiles}=require('../site/competitive-builds.js');
const {track}=require('./track-evidence.cjs');
const ROOT=path.resolve(__dirname,'..');
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const validDigest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function permitted(p,source){
 return p?.schemaVersion===1&&p.source===source&&p.localStorageConfirmed===true&&p.researchUseConfirmed===true&&typeof p.permissionReference==='string'&&!!p.permissionReference.trim();
}
function directory(dir){
 if(!dir)throw Error('Supply an archive folder outside the repository');
 const target=path.resolve(dir);
 const within=(a,b)=>a===b||a.startsWith(b+path.sep);
 if(within(target,ROOT))throw Error('Archive must be outside repository');
 fs.mkdirSync(target,{recursive:true});
 const real=fs.realpathSync(target);
 if(within(real,fs.realpathSync(ROOT)))throw Error('Archive resolves inside repository');
 return real;
}
// Atomic exclusive publish; identical reimports are no-ops. Interrupted temp
// files are not visible to readers. A different file at that key is corruption.
function immutable(dir,key,value){
 if(!validDigest(key))throw Error('Invalid archive key');
 fs.mkdirSync(dir,{recursive:true});
 if(fs.lstatSync(dir).isSymbolicLink())throw Error('Archive subdirectory cannot be a symbolic link');
 const file=path.join(dir,key+'.json'),tmp=path.join(dir,'.'+randomUUID()+'.tmp'),body=JSON.stringify(value)+'\n';
 try{
  fs.writeFileSync(tmp,body,{flag:'wx',mode:0o600});
  try{fs.linkSync(tmp,file);return {file,added:true};}
  catch(e){if(e.code!=='EEXIST')throw e;if(fs.lstatSync(file).isSymbolicLink()||fs.readFileSync(file,'utf8')!==body)throw Error('Archive key conflict or corruption');return {file,added:false};}
 }finally{fs.rmSync(tmp,{force:true});}
}
async function archive(dir,shared,validation,permission){
 if(!permitted(permission,'Limitless'))throw Error('Confirm local storage and research permission before archiving');
 if(shared?.ladder&&!permission.additionalSources?.some(p=>permitted(p,'MetaRoll')))throw Error('Confirm MetaRoll permission for bundled ladder evidence');
 await loadFiles(shared,validation);
 const root=directory(dir),payload={schemaVersion:1,kind:'metalab-archived-evidence',shared,validation};
 const key=sha(payload);
 const sources=[permission,...(shared.ladder?permission.additionalSources.filter(p=>permitted(p,'MetaRoll')):[])];
 for(const p of sources){
  const receipt={schemaVersion:1,kind:'metalab-archive-permission',source:p.source,snapshotKey:key,permissionReference:p.permissionReference};
  immutable(path.join(root,'permissions'),sha(receipt),receipt);
 }
 return {...immutable(path.join(root,'snapshots'),key,payload),key};
}
async function pairs(dir){
 const root=directory(dir),folder=path.join(root,'snapshots');
 if(!fs.existsSync(folder))return [];
 if(fs.lstatSync(folder).isSymbolicLink())throw Error('Archive subdirectory cannot be a symbolic link');
 const out=[];
 for(const name of fs.readdirSync(folder).sort()){
  if(!/^[a-f0-9]{64}\.json$/.test(name))continue;
  const file=path.join(folder,name);
  if(!fs.lstatSync(file).isFile())throw Error('Invalid archive entry');
  const p=read(file);
  if(p.kind!=='metalab-archived-evidence'||p.schemaVersion!==1||sha(p)!==name.slice(0,-5))throw Error('Archive checksum mismatch: '+name);
  await loadFiles(p.shared,p.validation);out.push({shared:p.shared,validation:p.validation});
 }
 return out;
}
async function inspect(dir){
 const list=await pairs(dir),events=new Map();
 for(const p of list)for(const e of p.shared.events){
  const a=events.get(e.id)||[];
  a.push({retrievedAt:p.shared.retrievedAt,sourceDigest:p.shared.contentDigest,validationDigest:sha(p.validation),final:e.final,rows:e.teams.length});
  events.set(e.id,a);
 }
 return {schemaVersion:1,kind:'metalab-archive-index',snapshots:list.length,events:[...events.entries()].map(([id,versions])=>({id,versions:versions.sort((a,b)=>Date.parse(a.retrievedAt)-Date.parse(b.retrievedAt)||a.sourceDigest.localeCompare(b.sourceDigest))}))};
}
async function main(){
 const [cmd,dir,...args]=process.argv.slice(2);
 if(cmd==='add'){
  const [shared,validation,permission]=args;if(!permission)throw Error('Usage: archive-evidence.cjs add ARCHIVE SHARED VALIDATION PERMISSION.json');
  const r=await archive(dir,read(shared),read(validation),read(permission));console.log(JSON.stringify({key:r.key,added:r.added}));return;
 }
 if(cmd==='index'){console.log(JSON.stringify(await inspect(dir),null,2));return;}
 if(cmd==='stats'){
  const [out]=args;if(!out)throw Error('Supply statistics output path');
  const folder=directory(path.dirname(path.resolve(out))),target=path.join(folder,path.basename(out));
  const report=await track(await pairs(dir));fs.writeFileSync(target,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});return;
 }
 throw Error('Expected add, index or stats');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={archive,pairs,inspect,permitted,directory,immutable,sha};
