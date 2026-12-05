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
  await navigate('damage');
  assert.equal(await page.locator('#lab-calculate').isDisabled(),true);
  assert.equal(await result.isVisible(),false);
  assert.equal(await page.locator('#damageLab .lab-field-panel').getAttribute('open'),null);
  const teamBefore=await page.evaluate(()=>JSON.stringify(current().team));
  await cards.a.locator('.lab-species select').selectOption('Aerodactyl');
  await cards.d.locator('.lab-species select').selectOption('Clefable-Mega');
  assert.equal(await cards.a.locator('.lab-species select').inputValue(),'Aerodactyl');
  assert.equal(await cards.d.locator('.lab-species select').inputValue(),'Clefable-Mega');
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
  await page.setViewportSize({width:390,height:844});
  await navigate('optimizer');
  assert.equal(await page.locator('#view-optimizer').isVisible(),true);
  assert.equal(await page.locator('#lab-calculate').isDisabled(),true);
  assert.equal(await page.locator('#damageLab .lab-attack-select select').count(),1);
  await navigate('strategy');
  assert.equal(await page.locator('#view-strategy').isVisible(),true);
  assert.match(await page.locator('#view-strategy').innerText(),/Coming soon/);
  assert.equal(await page.locator('#view-optimizer').isVisible(),false);
  assert.equal(await page.locator('script[src*="strategy/"]').count(),0,'Research engine must remain offline');
  await page.locator('#view-strategy').getByRole('button',{name:'Open Team Check'}).click();
  assert.equal(await page.locator('#view-coach').isVisible(),true);
  assert.equal(await page.evaluate(()=>JSON.stringify(current().team)),teamBefore);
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
