import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';
const engine=process.argv[2];assert(['chromium','webkit'].includes(engine));
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright');
const origin='http://127.0.0.1:4179',out=resolve('sc-l09-evidence',engine);
await mkdir(out,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4179','--strictPort'],{stdio:['ignore','pipe','pipe']});
let browser;
try{
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Vite startup timeout')),30000);server.stdout.on('data',b=>{process.stdout.write(b);if(String(b).includes('http://127.0.0.1:4179')){clearTimeout(timeout);resolve();}});server.stderr.on('data',b=>process.stderr.write(b));server.once('exit',code=>{clearTimeout(timeout);reject(Error('Vite exit '+code));});});
 browser=await pw[engine].launch({headless:true});
 const results=[];
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'fr-FR'}),page=await context.newPage(),errors=[],external=[];
  page.on('pageerror',e=>errors.push(String(e)));await context.route('**/*',route=>{const url=route.request().url();if(!url.startsWith(origin+'/')&&!url.startsWith('data:')){external.push(url);return route.abort();}return route.continue();});
  const capture=async(name,heading)=>{await page.getByRole('heading',{name:heading,exact:true}).waitFor();await page.evaluate(()=>document.fonts.ready);const dimensions=await page.evaluate(()=>({width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight}));await page.screenshot({path:out+'/'+viewport.width+'-'+name+'.png',animations:'disabled',fullPage:true});results.push({name,viewport,dimensions});};
  await page.goto(origin+'/');await page.getByRole('button',{name:'Assistant FACTEA',exact:true}).waitFor();await page.getByRole('button',{name:'Assistant FACTEA',exact:true}).isEnabled().then(async enabled=>{if(!enabled)await page.waitForFunction(()=>!document.querySelector('button[aria-label="Assistant FACTEA"]')?.disabled);});
  await capture('BEFORE-dashboard','Tableau de bord');await page.getByRole('button',{name:'Assistant FACTEA',exact:true}).click();await capture('BEFORE-assistant','Assistant FACTEA');
  await page.goto(origin+'/labs/smart-calculator-l09/reference.html');await capture('REFERENCE-smart-calculator','Smart Calculator');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);await context.close();
 }
 await writeFile(out+'/report.json',JSON.stringify({engine,scope:'actual fresh dev app BEFORE; static proposed reference; no product implementation or score',results},null,2));console.log('SC_L09_BASELINE',JSON.stringify({engine,captures:results.length,results}));
}finally{if(browser)await browser.close();server.kill();if(server.exitCode===null)await once(server,'exit');}
