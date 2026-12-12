/* Real Chromium integration smoke test using only local site assets.
 * No external ranking or sprite requests are needed to verify mechanics UX.
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../site');
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+path.sep))throw Error('Invalid path');
  const data=await fs.readFile(file);
  const type={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json','.css':'text/css'}[path.extname(file)]||'application/octet-stream';
  res.writeHead(200,{'Content-Type':type});res.end(data);
 }catch{res.writeHead(404);res.end('Not found');}
});
(async()=>{
 let browser,page;
 const errors=[];
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true});
  page=await browser.newPage({viewport:{width:1280,height:900}});
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>{errors.push(e.message);console.error('Browser page error:',e.stack||e.message);});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  const navigate=view=>page.locator('.nav [data-view="'+view+'"]').click();
  async function source(value){const advanced=page.locator('#rankingAdvanced');if(await advanced.getAttribute('open')===null)await advanced.locator('summary').click();await page.getByLabel('Ranking source',{exact:true}).selectOption(value);}
  const result=page.locator('#lab-results');
  const numeric=page.locator('#lab-results .lab-big').first();
  const cards={a:page.locator('#damageLab .lab-offense').first(),d:page.locator('#damageLab .lab-defense')};
  const select=(key,label,value)=>cards[key].getByLabel(label,{exact:true}).selectOption(value);
  async function points(key,values){
   for(const [i,label] of ['HP','Atk','Def','SpA','SpD','Spe'].entries()){
    const input=cards[key].getByLabel(label,{exact:true});await input.fill(String(values[i]));await input.press('Tab');
   }
  }
  async function damageText(pattern){
   await numeric.waitFor({state:'visible'});assert.match(await numeric.innerText(),pattern);
  }
  assert.equal(await page.locator('#rankColumnLabel').innerText(),'Order');
  assert.match(await page.locator('#statsRangeNote').innerText(),/not verified ranks/);
  assert.equal(await page.locator('#rankings .stats-usage').first().innerText(),'—');
  const spot=page.locator('#tournamentSpotlight');
  await spot.waitFor({state:'visible'});
  assert.match(await spot.locator('.tournament-card').first().innerText(),/MetaVGC Arena #6/);
  assert.match(await spot.locator('.tournament-card').first().innerText(),/114 players/);
  assert.match(await spot.locator('.tournament-card').first().innerText(),/59\.6%/);
  assert.match(await spot.locator('.tournament-card').nth(1).innerText(),/Friday Fight Night #84/);
  assert.match(await spot.locator('.tournament-card').nth(1).innerText(),/65\.3%/);
  assert.equal(await spot.getByRole('link',{name:'Results',exact:true}).first().getAttribute('href'),'https://play.limitlesstcg.com/tournament/6b101d30ada8eea1c94d7699/standings');
  await spot.locator('summary').click();
  assert.equal(await spot.locator('.tournament-history-row').count(),7);
  await page.getByLabel('Battle format',{exact:true}).selectOption('Singles');
  assert.equal(await spot.isVisible(),false);
  await page.getByLabel('Battle format',{exact:true}).selectOption('Doubles');
  assert.equal(await spot.isVisible(),true);
  console.log('Tournament spotlight browser QA passed: latest/large distinction, source links, exact event share and Doubles isolation.');
  await navigate('damage');
  assert.equal(await page.locator('#lab-calculate').isDisabled(),true);
  assert.equal(await result.isVisible(),false);
  assert.equal(await page.locator('#damageLab .lab-field-panel').getAttribute('open'),null);
  const teamBefore=await page.evaluate(()=>JSON.stringify(current().team));
  await cards.a.locator('.lab-species select').selectOption('Aerodactyl');
  await cards.d.locator('.lab-species select').selectOption('Clefable-Mega');
  assert.equal(await cards.a.locator('.lab-species select').inputValue(),'Aerodactyl');
  assert.equal(await cards.d.locator('.lab-species select').inputValue(),'Clefable-Mega');
  assert.match(await cards.a.innerText(),/role-template starting point/);
  assert.equal(errors.length,0,errors.join('\n'));
  assert.equal(await cards.a.getByRole('combobox',{name:'Ability',exact:true}).count(),1,'Ability must have a unique accessible name');
  await select('a','Ability','Pressure');
  await select('a','Nature','Jolly');await select('a','Item','');
  await select('d','Nature','Modest');
  await points('a',[2,32,0,0,0,32]);await points('d',[32,0,0,32,0,2]);
  const move=page.locator('#damageLab .lab-attack-select select').first();
  assert.equal(await move.locator('option[value="Spore"]').count(),0);
  await move.selectOption('Rock Slide');
  await page.locator('#lab-calculate').click();await damageText(/86–104 HP/);
  await select('a','Item','Choice Band');await damageText(/132–156 HP/);
  await select('a','Item','');await damageText(/86–104 HP/);
  await select('a','Nature','Adamant');await damageText(/98–116 HP/);
  await select('a','Nature','Jolly');await damageText(/86–104 HP/);
  await page.getByRole('button',{name:'Optimize defender to survive',exact:true}).click();
  assert.equal(await page.locator('#view-optimizer').isVisible(),true);
  assert.equal(await move.inputValue(),'Rock Slide');
  assert.equal(await page.locator('#view-damage').isVisible(),false);
  assert.equal(await result.isVisible(),false);
  await page.locator('#lab-calculate').click();
  await damageText(/86–104 HP/);
  assert.match(await result.innerText(),/Already achieved/);
  assert.match(await result.innerText(),/Recommended/);
  await page.getByRole('button',{name:'Test in damage calculator',exact:true}).click();
  assert.equal(await page.locator('#view-damage').isVisible(),true);
  await damageText(/86–104 HP/);
  assert.equal(await page.evaluate(()=>JSON.stringify(current().team)),teamBefore,'No unapproved team edits');
  await page.getByRole('button',{name:'Reset',exact:true}).click();
  assert.equal(await result.isVisible(),false);
  assert.equal(await page.locator('#lab-calculate').isDisabled(),true);

  // A stale optimizer recommendation must not overwrite edits made after loading a team slot.
  await page.evaluate(()=>{current().team[0]={...blank(),name:'Clefable-Mega',item:'Clefablite',ability:'Magic Guard',nature:'Modest',sp:'32 / 0 / 0 / 32 / 0 / 2'};save();});
  await navigate('optimizer');
  await select('d','Load from my team','0');
  await cards.a.locator('.lab-species select').selectOption('Aerodactyl');
  await select('a','Ability','Pressure');
  await select('a','Nature','Jolly');
  await points('a',[2,32,0,0,0,32]);
  await move.selectOption('Rock Slide');
  await page.locator('#lab-calculate').click();
  const applyStale=page.getByRole('button',{name:'Take me there · apply to team',exact:true});
  await applyStale.waitFor();
  await page.evaluate(()=>{current().team[0].nature='Bold';save();});
  await applyStale.click();
  assert.match(await result.innerText(),/Team build changed; reload it/);
  assert.equal(await page.evaluate(()=>current().team[0].nature),'Bold');
  await page.evaluate(saved=>{current().team=JSON.parse(saved);save();renderTeam();},teamBefore);
  await navigate('damage');
  console.log('V0.5 team apply guard QA passed: no stale optimizer overwrite.');
  // Synthetic UI fixture: normalized legal-looking distinct sets; stubbed
  // legality here tests browser import only, never competitive performance.
  const {loadCatalogue}=require('../scripts/evidence-catalogue.cjs');
  const {eventMetadata,normalizeStandings}=require('../scripts/competitive-evidence.cjs');
  const {share}=require('../scripts/shared-evidence.cjs');
  const {evaluate}=require('../scripts/validate-evidence.cjs');
  const cat=loadCatalogue(),date='2026-12-05T12:00:00Z';
  const event=eventMetadata({id:'000000000000000000000001',name:'Synthetic Regulation M-D event',date:'2026-12-02T18:00:00Z',game:'VGC',format:'M-D',players:1,isPublic:true,decklists:true,finished:true},Date.parse(date));
  const pokemon=[
   {species:'Rillaboom',item:'Assault Vest',ability:'Grassy Surge',nature:'Adamant',moves:['Fake Out','Wood Hammer','Grassy Glide','U-turn']},
   {species:'Heatran',item:'Heatranite',ability:'Flash Fire',nature:'Modest',moves:['Protect','Heat Wave','Earth Power','Magma Storm']},
   {species:'Ninetales-Alola',item:'Light Clay',ability:'Snow Warning',nature:'Timid',moves:['Protect','Blizzard','Aurora Veil','Encore']},
   {species:'Gholdengo',item:'Choice Specs',ability:'Good as Gold',nature:'Modest',moves:['Make It Rain','Shadow Ball','Thunderbolt','Trick']},
   {species:'Garchomp',item:'Garchompite Z',ability:'Rough Skin',nature:'Modest',moves:['Protect','Earth Power','Draco Meteor','Power Gem']},
   {species:'Regieleki',item:'Life Orb',ability:'Transistor',nature:'Rash',moves:['Protect','Thunderbolt','Volt Switch','Wild Charge']}
  ];
  const e=normalizeStandings(event,[{player:'synthetic-fixture',placing:1,record:{wins:3,losses:1,ties:0},decklist:{pokemon}}],cat);
  assert.equal(e.players[0].usable,true,JSON.stringify(e.players[0]));
  const shared=share({schemaVersion:1,regulation:'M-D',format:'Doubles',retrievedAt:date,events:[e],ladder:null,errors:[]});
  const validation=evaluate(shared,cat,()=>[]);
  const dialog=page.getByRole('dialog',{name:'Competitive builds'});
  const loadButton=card=>card.getByRole('button',{name:'Load competitive build',exact:true});
  await cards.a.locator('.lab-species select').selectOption('Rillaboom');
  await loadButton(cards.a).click();
  // No hosted feed yet: verify the manual fallback appears without breaking the calculator.
  await dialog.getByText('Automatic competitive feed is not available.',{exact:false}).waitFor();
  await dialog.getByLabel('Evidence JSON files').setInputFiles([
   {name:'fixture-shared.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(shared))},
   {name:'fixture-validation.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(validation))}
  ]);
  await dialog.getByRole('button',{name:'Import evidence',exact:true}).click();
  await dialog.getByLabel('Tournament build',{exact:true}).selectOption('0');
  await dialog.getByRole('button',{name:'Use this build',exact:true}).click();
  assert.match(await dialog.innerText(),/Choose six legal Stat Points/);
  await dialog.getByLabel('Stat Point source',{exact:true}).selectOption('physical');
  await dialog.getByRole('button',{name:'Use this build',exact:true}).click();
  assert.equal(await dialog.count(),0);
  assert.equal(await cards.a.getByLabel('Item',{exact:true}).inputValue(),'Assault Vest');
  assert.equal(await cards.a.getByLabel('Nature',{exact:true}).inputValue(),'Adamant');
  assert.equal(await cards.a.getByLabel('Atk',{exact:true}).inputValue(),'32');
  assert.equal(await page.evaluate(()=>JSON.stringify(current().team)),teamBefore);
  await navigate('optimizer');
  await cards.d.locator('.lab-species select').selectOption('Rillaboom');
  await loadButton(cards.d).click();
  await dialog.getByLabel('Tournament build',{exact:true}).selectOption('0');
  await dialog.getByLabel('Stat Point source',{exact:true}).selectOption('manual');
  await dialog.getByLabel('Manual Stat Points',{exact:true}).fill('32 / 32 / 0 / 0 / 2 / 0');
  await dialog.getByRole('button',{name:'Use this build',exact:true}).click();
  assert.equal(await cards.d.getByLabel('HP',{exact:true}).inputValue(),'32');
  assert.equal(await page.evaluate(()=>JSON.stringify(current().team)),teamBefore);
  await page.evaluate(()=>{addToTeam({name:'Rillaboom'});openBuildEditor(0);});
  await page.locator('#buildSelected').getByRole('button',{name:'Load competitive build',exact:true}).click();
  await dialog.getByLabel('Tournament build',{exact:true}).selectOption('0');
  await dialog.getByLabel('Stat Point source',{exact:true}).selectOption('physical');
  await dialog.getByRole('button',{name:'Use this build',exact:true}).click();
  const built=await page.evaluate(()=>current().team[0]);
  assert.equal(built.item,'Assault Vest');assert.equal(built.move4,'U-turn');
  assert.match(built.notes,/SP assumption: estimated/);

  // Beta only: the existing wizard remains unchanged until the optional panel opens.
  const beta=page.locator('.benchmark-beta');
  assert.equal(await beta.getAttribute('open'),null);
  const betaBefore=await page.evaluate(()=>JSON.stringify(current().team));
  await beta.locator('summary').click();
  await beta.getByLabel('Benchmark opponent',{exact:true}).selectOption('Heatran-Mega');
  await beta.getByLabel('Benchmark your attack',{exact:true}).selectOption('Wood Hammer');
  await beta.getByLabel('Benchmark opponent attack',{exact:true}).selectOption('Heat Wave');
  await beta.getByRole('button',{name:'Compare matchup',exact:true}).click();
  assert.match(await beta.innerText(),/Hypothetical opponent/);
  assert.match(await beta.innerText(),/Outgoing damage/);
  assert.match(await beta.innerText(),/Incoming damage/);
  assert.match(await beta.innerText(),/Speed/);
  assert.equal(await beta.locator('.benchmark-beta-tile').count(),3);
  assert.equal(await page.evaluate(()=>JSON.stringify(current().team)),betaBefore);
  await page.screenshot({path:'benchmark-beta-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await beta.scrollIntoViewIfNeeded();
  await page.screenshot({path:'benchmark-beta-mobile.png',fullPage:true});
  await page.setViewportSize({width:1280,height:900});
  await beta.getByRole('button',{name:'Optimize survival',exact:true}).click();
  assert.equal(await page.locator('#view-optimizer').isVisible(),true);
  assert.equal(await cards.d.locator('.lab-species select').inputValue(),'Rillaboom');
  assert.equal(await cards.a.locator('.lab-species select').inputValue(),'Heatran-Mega');
  assert.equal(await move.inputValue(),'Heat Wave');
  assert.equal(await result.isVisible(),false);
  assert.equal(await page.evaluate(()=>JSON.stringify(current().team)),betaBefore);
  await navigate('building');
  console.log('Competitive Benchmarks beta QA passed: optional panel, explicit scenario, read-only calculation, mobile preview and optimizer transfer.');

  await page.evaluate(saved=>{current().team=JSON.parse(saved);save();renderTeam();},teamBefore);
  console.log('Competitive picker browser QA passed: explicit local import, manual and estimated SP, three tools and no unapproved team edits.');
  // New browser session exercises automatic delivery from a synthetic same-origin feed.
  const {prepare}=require('../scripts/publish-evidence.cjs');
  const feedTime=Date.parse('2026-12-07T06:00:00Z');
  const feed=await prepare(shared,validation,cat,feedTime,[]);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.clock.setFixedTime(new Date(feedTime));
  let outage=false;
  await page.route('**/competitive-feed.json',route=>outage?route.fulfill({status:503,body:'Unavailable'}):route.fulfill({json:feed}));
  await navigate('damage');
  await cards.a.locator('.lab-species select').selectOption('Rillaboom');
  await loadButton(cards.a).click();
  await dialog.getByText('Validated tournament snapshot:',{exact:false}).waitFor();
  await dialog.getByLabel('Tournament build',{exact:true}).selectOption('0');
  await dialog.getByLabel('Stat Point source',{exact:true}).selectOption('physical');
  await dialog.getByRole('button',{name:'Use this build',exact:true}).click();
  assert.equal(await cards.a.getByLabel('Item',{exact:true}).inputValue(),'Assault Vest');
  outage=true;
  await loadButton(cards.a).click();
  await dialog.getByText('Refresh unavailable. Using last validated snapshot:',{exact:false}).waitFor();
  await dialog.getByLabel('Tournament build',{exact:true}).selectOption('0');
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  assert.equal(await page.evaluate(()=>JSON.stringify(current().team)),teamBefore);
  console.log('Automatic competitive feed browser QA passed: same-origin import, explicit SP assumptions, last validated session fallback and no team edits.');

  // Usage values are synthetic UI fixtures, never actual usage.
  await page.evaluate(()=>{
   board={regulation:'M-D',season:'M9',sources:{
    'cbd-Doubles':{status:'ok',rows:[{name:'Rillaboom',position:1,usage:null}]},
    'smogon-Doubles':{status:'ok',rows:[
     {name:'Heatran-Mega',position:1,usage:32.74},
     {name:'Heatran',position:2,usage:10},
     {name:'Rillaboom',position:3,usage:38.44},
     {name:'Sneasler',position:4,usage:0},
     {name:'Whimsicott',position:5,usage:null},
     {name:'Regidrago',position:6,usage:101}]},
    'smogon-Singles':{status:'ok',rows:[{name:'Rillaboom',position:1,usage:12.34}]},
    'limitless-Doubles':{status:'ok',note:'Synthetic 100 submitted teams',rows:[{name:'Heatran',position:1,usage:50.5}] }
   }};
   current().feed='smogon';renderRanks();
  });
  await navigate('building');
  await page.evaluate(()=>showBuilderPicker());
  const pick=page.locator('#pickList .pick-row');
  const usage=pick.locator('.pick-usage');
  assert.equal(await usage.nth(0).getAttribute('aria-label'),'Usage 32.7% for Mega Heatran');
  assert.match(await usage.nth(0).innerText(),/Mega Heatran/);
  assert.equal(await usage.nth(1).innerText(),'38.4%');
  assert.equal(await usage.nth(2).innerText(),'0.0%');
  assert.equal(await usage.nth(3).innerText(),'—');
  assert.equal(await usage.nth(4).innerText(),'—');
  assert.deepEqual(await pick.first().evaluate(r=>Array.from(r.children,x=>x.className)),['pick-rank','pokemon-info','pick-usage','rank-add']);
  await page.getByLabel('Search Pokémon',{exact:true}).fill('rillaboom');
  assert.equal(await usage.count(),1);assert.equal(await usage.first().innerText(),'38.4%');
  await page.getByLabel('Search Pokémon',{exact:true}).fill('');
  await navigate('stats');
  assert.equal(await page.locator('#rankColumnLabel').innerText(),'Rank');
  assert.match(await page.locator('#rankings .stats-usage').first().innerText(),/32\.7%/);
  await source('cbd');
  assert.equal(await page.locator('#rankings .stats-usage').first().innerText(),'—');
  const rankPopulation=page.getByLabel('Ranking population',{exact:true}),buildPopulation=page.getByLabel('Builder ranking population',{exact:true});
  assert.equal(await rankPopulation.inputValue(),'ladder');
  await rankPopulation.selectOption('tournaments');
  assert.match(await page.locator('#source').innerText(),/provisional tournament sample/);
  assert.equal(await page.locator('#rankings .stats-usage').first().innerText(),'50.5%');
  await page.locator('#rankings .name').first().click();
  assert.match(await page.locator('#detailStatus').innerText(),/No ladder statistics are substituted/);
  await navigate('building');
  assert.equal(await buildPopulation.inputValue(),'tournaments');
  assert.equal(await usage.first().innerText(),'50.5%');
  await buildPopulation.selectOption('ladder');
  assert.equal(await usage.first().innerText(),'—');
  await navigate('stats');
  assert.equal(await rankPopulation.inputValue(),'ladder');
  assert.equal(await page.locator('#feed').inputValue(),'cbd');
  assert.equal(await page.locator('#detailTitle').innerText(),'Pokémon stats');
  await page.evaluate(()=>{delete board.sources['limitless-Doubles'];renderRanks();});
  await rankPopulation.selectOption('tournaments');
  assert.match(await page.locator('#statsRangeNote').innerText(),/No verified current tournament ranking snapshot/);
  assert.equal(await page.locator('#rankings .stats-usage').count(),0);
  await rankPopulation.selectOption('ladder');
  await navigate('building');
  console.log('Population selector QA passed: shared menus, distinct percentages, no ladder substitution, unavailable data and restored ladder source.');
  assert.equal(await usage.first().innerText(),'—');
  await page.getByLabel('Battle format',{exact:true}).selectOption('Singles');
  await navigate('stats');
  assert.equal(await page.locator('#rankPopulation option[value="tournaments"]').isDisabled(),true);
  await source('smogon');
  await navigate('building');
  assert.equal(await usage.first().innerText(),'12.3%');
  await page.getByLabel('Battle format',{exact:true}).selectOption('Doubles');
  await navigate('stats');
  await source('smogon');
  await navigate('building');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await pick.first().evaluate(r=>r.scrollWidth<=r.clientWidth+1),true,'Mobile usage row must not overflow');
  console.log('Picker usage browser QA passed: exact form, missing and zero values, source/format changes, search and mobile layout.');

  // Full-rank and distinct preview-usage regression; fixture only.
  await navigate('stats');
  await page.evaluate(()=>{
   window.qaPreviousBoard=board;
   const names=['Heatran-Mega','Rillaboom','Whimsicott'];
   const seen=new Set(names.map(familyKey));
   for(const r of catalogueRows()){
    if(names.length>=45)break;
    const k=familyKey(r.base);if(seen.has(k))continue;seen.add(k);names.push(r.base);
   }
   board={...board,sources:{...board.sources,
    'cbd-Doubles':{status:'ok',season:'M9',rows:names.map((name,i)=>({name,position:i+1,usage:null}))},
    'replay-Doubles':{status:'ok',season:'M9',captured:new Date().toISOString(),note:'Synthetic 40 public BO1 games',rows:[
     {name:'Heatran',position:1,usage:25},
     {name:'Rillaboom',position:2,usage:42.5}
    ]}
   }};
  });
  await source('cbd');
  assert.equal(await page.locator('#rankings tr').count(),20);
  assert.equal(await page.locator('#usageColumnLabel').innerText(),'Showdown preview %');
  assert.match(await page.locator('#source').innerText(),/Rank: in-game/);
  assert.equal(await page.locator('#rankings .stats-usage .pick-usage').first().getAttribute('aria-label'),'Showdown preview usage 25.0% for Heatran');
  assert.match(await page.locator('#rankings .stats-usage').nth(1).innerText(),/42\.5%/);
  assert.equal(await page.locator('#rankings .stats-usage').nth(2).innerText(),'—');
  await page.locator('[data-context="stats"][data-range="rest"]').click();
  assert.equal(await page.locator('#rankings tr').first().locator('td').first().innerText(),'21');
  assert.equal(await page.locator('#rankings tr').nth(10).locator('td').first().innerText(),'31');
  assert.equal(await page.locator('#rankings tr').nth(24).locator('td').first().innerText(),'45');
  await page.locator('[data-context="stats"][data-range="top"]').click();
  await navigate('building');
  assert.equal(await usage.first().getAttribute('aria-label'),'Showdown preview usage 25.0% for Heatran');
  await page.locator('[data-context="building"][data-range="rest"]').click();
  assert.equal(await pick.nth(10).locator('.pick-rank').innerText(),'31');
  await page.locator('[data-context="building"][data-range="top"]').click();
  await page.evaluate(()=>{board.sources['replay-Doubles'].status='stale';renderRanks();});
  assert.equal(await usage.first().innerText(),'—');
  await page.evaluate(()=>{board=window.qaPreviousBoard;delete window.qaPreviousBoard;renderRanks();});
  await navigate('stats');
  await source('smogon');
  await navigate('building');
  console.log('Full ranking and distinct preview usage QA: 45 ranked groups, #31 in both views, source provenance and stale suppression.');

  // Synthetic summary response: test rotation without scraping or real publication.
  const summaryApi=require('../site/tournament-summary.js');
  const summaryBody={kind:'metalab-tournament-summary',schemaVersion:1,source:'Limitless',regulation:'M-D',format:'Doubles',retrievedAt:'2026-12-07T00:01:00Z',sourceDigest:'a'.repeat(64),events:[
   {id:'000000000000000000000002',title:'Synthetic previous tournament',date:'2026-12-05T18:00:00Z',players:180,acceptedTeams:100,referenceTeams:20,usage:[{species:'Rillaboom',count:60},{species:'Sneasler',count:40},{species:'Heatran',count:30}],winningTeam:null},
   {id:'000000000000000000000003',title:'Synthetic latest tournament',date:'2026-12-06T15:00:00Z',players:130,acceptedTeams:100,referenceTeams:20,usage:[{species:'Rillaboom',count:60},{species:'Heatran',count:55},{species:'Sneasler',count:30}],winningTeam:['Rillaboom','Heatran','Sneasler','Whimsicott','Regidrago','Primarina']}
  ]};
  const summary={...summaryBody,contentDigest:await summaryApi.digest(summaryBody)};
  let summaryRemoved=false;
  await page.route('**/tournament-summary.json',route=>summaryRemoved?route.fulfill({status:404,body:'Unavailable'}):route.fulfill({json:summary}));
  await navigate('stats');
  await page.evaluate(async now=>window.MetaLabTournamentSpotlight.refresh(document.getElementById('tournamentSpotlight'),'Doubles',fetch,now),feedTime+600000);
  await spot.getByText('Synthetic latest tournament',{exact:true}).first().waitFor();
  assert.match(await spot.locator('.tournament-card').first().innerText(),/60\.0%/);
  assert.match(await spot.locator('.tournament-card').first().innerText(),/100 accepted teams/);
  assert.match(await spot.locator('.tournament-card').nth(1).innerText(),/Synthetic previous tournament/);
  summaryRemoved=true;
  await page.evaluate(async now=>window.MetaLabTournamentSpotlight.refresh(document.getElementById('tournamentSpotlight'),'Doubles',fetch,now),feedTime+1200000);
  assert.match(await spot.locator('.tournament-card').first().innerText(),/MetaVGC Arena #6/);
  console.log('Automatic spotlight browser QA passed: latest large-event rotation, accepted-team denominator and denied/removed feed fallback.');
  await page.getByLabel('Battle format',{exact:true}).selectOption('Singles');
  await navigate('damage');
  await cards.a.locator('.lab-species select').selectOption('Rillaboom');
  await cards.a.locator('.lab-advanced > summary').click();
  await cards.a.getByRole('button',{name:'Load historical choices',exact:true}).click();
  assert.match(await cards.a.innerText(),/Historical singles choices combined with a role template/);
  await page.getByLabel('Battle format',{exact:true}).selectOption('Doubles');
  console.log('V0.5 audit browser QA passed: watchlist labels, Stats usage, visible assumptions and format-specific historical choices.');

  await page.setViewportSize({width:390,height:844});
  await navigate('optimizer');
  assert.equal(await page.locator('#view-optimizer').isVisible(),true);
  assert.equal(await page.locator('#lab-calculate').isDisabled(),true);
  assert.equal(await page.locator('#damageLab .lab-attack-select select').count(),1);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('Browser QA passed: empty state, legal attacks, live damage, transfers, reset, no team mutation, mobile navigation.');
 }catch(err){
  if(page){
   console.error('Browser QA failure state:',await page.locator('#damageLab').innerText().catch(()=>'(unavailable)'));
   await page.screenshot({path:'browser-qa-failure.png',fullPage:true,timeout:5000}).catch(()=>{});
  }
  throw err;
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1;});
