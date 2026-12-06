import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {resolve} from 'node:path';
const engine=process.argv[2];assert(['chromium','webkit'].includes(engine));
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright');
const origin='http://127.0.0.1:4179',out=resolve('sc-l09-evidence',engine);
await mkdir(out,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:4179,strictPort:true},clearScreen:false});
let browser;
try{
 await server.listen();
 const response=await fetch(origin+'/',{signal:AbortSignal.timeout(10000),redirect:'error'});
 assert.equal(response.status,200);
 assert.match(await response.text(),/<div id="root"><\/div>/);
 console.log('SC_L09_VITE_HTTP_READY',origin);
 browser=await pw[engine].launch({headless:true});
 const results=[];
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'fr-FR'}),page=await context.newPage(),errors=[],external=[];
  page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')console.error('SC_L09_BROWSER_CONSOLE',m.text());});page.on('requestfailed',r=>console.error('SC_L09_REQUEST_FAILED',r.url(),r.failure()?.errorText));await context.route('**/*',route=>{const url=route.request().url();if(!url.startsWith(origin+'/')&&!url.startsWith('data:')){external.push(url);return route.abort();}return route.continue();});
  const capture=async(name,heading)=>{await page.getByRole('heading',{name:heading,exact:true}).waitFor();await page.evaluate(()=>document.fonts.ready);const dimensions=await page.evaluate(()=>({width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight}));await page.screenshot({path:out+'/'+viewport.width+'-'+name+'.png',animations:'disabled',fullPage:true});results.push({name,viewport,dimensions});};
  try{
  await page.goto(origin+'/');await page.getByRole('button',{name:'Assistant FACTEA',exact:true}).waitFor();await page.getByRole('button',{name:'Assistant FACTEA',exact:true}).isEnabled().then(async enabled=>{if(!enabled)await page.waitForFunction(()=>!document.querySelector('button[aria-label="Assistant FACTEA"]')?.disabled);});
  await capture('BEFORE-dashboard','Tableau de bord');await page.getByRole('button',{name:'Assistant FACTEA',exact:true}).click();await capture('BEFORE-assistant','Assistant FACTEA');
  await page.goto(origin+'/labs/smart-calculator-l09/reference.html');await capture('REFERENCE-smart-calculator','Smart Calculator');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  }catch(error){
   await writeFile(out+'/'+viewport.width+'-failure.json',JSON.stringify({viewport,url:page.url(),error:String(error),errors,external},null,2));
   await page.screenshot({path:out+'/'+viewport.width+'-FAILURE.png',fullPage:true,timeout:5000}).catch(e=>console.error('Failure screenshot unavailable',String(e)));
   throw error;
  }finally{await context.close();}

 }
 await writeFile(out+'/report.json',JSON.stringify({engine,scope:'actual fresh dev app BEFORE; static proposed reference; no product implementation or score',results},null,2));console.log('SC_L09_BASELINE',JSON.stringify({engine,captures:results.length,results}));
}finally{try{if(browser)await browser.close();}finally{await server.close();}}
