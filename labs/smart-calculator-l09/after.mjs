import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const engine=process.argv[2];assert(['chromium','webkit'].includes(engine));const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),origin='http://127.0.0.1:4179',out='sc-l09-after/'+engine;
await mkdir(out,{recursive:true});const server=await createServer({server:{host:'127.0.0.1',port:4179,strictPort:true},clearScreen:false});let browser;
try{
 await server.listen();assert.equal((await fetch(origin+'/',{signal:AbortSignal.timeout(10000)})).status,200);browser=await pw[engine].launch({headless:true});
 const report=[];
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const ctx=await browser.newContext({viewport,deviceScaleFactor:1,locale:'fr-FR'}),page=await ctx.newPage(),errors=[],external=[];page.on('pageerror',e=>errors.push(String(e)));
  await ctx.route('**/*',r=>{if(!r.request().url().startsWith(origin+'/')&&!r.request().url().startsWith('data:')){external.push(r.request().url());return r.abort();}return r.continue();});
  const cap=async(name)=>{await page.evaluate(()=>document.fonts.ready);const dimensions=await page.evaluate(()=>({width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight}));assert.ok(dimensions.documentWidth<=viewport.width,'overflow '+name);await page.screenshot({path:out+'/'+viewport.width+'-AFTER-'+name+'.png',fullPage:true,animations:'disabled'});report.push({name,viewport,dimensions});};
  const click=async(name)=>page.getByRole('button',{name,exact:true}).click();
  try{
   await page.goto(origin);await page.getByRole('button',{name:'Assistant FACTEA',exact:true}).waitFor();await cap('dashboard');await click('Assistant FACTEA');await cap('assistant');await page.getByRole('button',{name:/Smart Calculator · laboratoire/}).click();
   await cap('library');await page.getByLabel('Décrivez votre besoin').fill('Projet: import\nAchat: 120 USD');await click('Structurer la description');await click('Marquer la proposition revue');assert.ok(await page.getByText('Proposition revue, aucun calcul ni transfert.').isVisible());
   await click(viewport.width<900?'Ouvrir l’exemple Import et distribution':'Import et distribution');await cap('data');
   await page.getByLabel('Prix central HT / kg').fill('-1');await click('Revoir les hypothèses');assert.ok(await page.getByRole('alert').filter({hasText:'Saisie ou calcul refusé'}).isVisible());
   await page.getByLabel('Prix central HT / kg').fill('250');await click('Conserver en mémoire');assert.ok(await page.getByRole('status').filter({hasText:'Brouillon conservé'}).isVisible());
   await page.getByLabel('Prix central HT / kg').fill('251');await click('Revoir les hypothèses');await page.getByRole('button',{name:'1 Modèle',exact:true}).click();await page.getByRole('button',{name:'Reprendre le brouillon en mémoire',exact:true}).filter({visible:true}).click();assert.equal(await page.getByLabel('Prix central HT / kg').inputValue(),'250');
   await click('Revoir les hypothèses');assert.ok(await page.getByRole('button',{name:'Calculer et comparer',exact:true}).isDisabled());await cap('review');await page.getByRole('checkbox').check();await click('Calculer et comparer');
   const profit=page.locator('[data-sc-profit]:visible'),peak=page.locator('[data-sc-peak]:visible');assert.equal(await profit.textContent(),'560,00 MAD');assert.equal(await peak.textContent(),'1\u202f570,00 MAD');await cap('result');
   await click('Expert');assert.equal(await profit.textContent(),'560,00 MAD');await cap('expert');await click('Simple');await click('Vérifier le rejeu');assert.ok(await page.getByRole('status').filter({hasText:'Rejeu validé'}).isVisible());assert.ok(await page.getByRole('button',{name:'Enregistrer et valider (L10)',exact:true}).isDisabled());
   await click('Modifier et recalculer');await page.getByLabel('Prix central HT / kg').fill('200');await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await profit.textContent(),'160,00 MAD');
   await click('1 Modèle');await click(viewport.width<900?'Ouvrir l’exemple Appels d’offres BPU/DQE':'Appels d’offres BPU/DQE');await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await profit.textContent(),'450,00 MAD');await cap('tender-result');
   await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.activeElement instanceof HTMLElement&&document.activeElement!==document.body));await click('Retour à l’assistant');assert.ok(await page.getByRole('heading',{name:'Assistant FACTEA',exact:true}).isVisible());assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  }catch(e){await writeFile(out+'/'+viewport.width+'-failure.json',JSON.stringify({error:String(e),errors,external},null,2));await page.screenshot({path:out+'/'+viewport.width+'-FAILURE.png',fullPage:true,timeout:5000}).catch(()=>{});throw e;}finally{await ctx.close();}
 }
 await writeFile(out+'/report.json',JSON.stringify({engine,report},null,2));console.log('SC_L09_AFTER_PASS',JSON.stringify({engine,captures:report.length,viewports:2,importProfit:'560',recalculated:'160',tenderProfit:'450',modeParity:true,reviewGate:true,sessionDraft:true,noTransfer:true}));
}finally{try{if(browser)await browser.close();}finally{await server.close();}}
