import {chromium,webkit} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
const origin='http://127.0.0.1:4179';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4179','--strictPort'],{stdio:'inherit'});
const reports=[];mkdirSync('proof',{recursive:true});
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin+'/probe.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 for(const [engine,kind] of [['chromium',chromium],['webkit',webkit]]){
  const b=await kind.launch({headless:true});
  try{for(const mode of ['ort','opencv','sdk']){
   const ctx=await b.newContext({serviceWorkers:'block'});
   const external=[],errors=[];
   await ctx.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/')||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();external.push(u);return route.abort();});
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e.stack||e)));
   let result;
   try{await page.goto(origin+'/probe.html?mode='+mode);await page.locator('#result').filter({hasText:'"status"'}).waitFor({timeout:30000});result=JSON.parse(await page.locator('#result').textContent());}catch(e){result={mode,status:'FAIL',error:String(e)};}
   if(errors.length||external.length||result.violations?.length)result.status='FAIL';
   reports.push({engine,...result,external,errors});console.log('P360_CSP_PROBE',JSON.stringify(reports.at(-1)));writeFileSync('proof/csp-probe.json',JSON.stringify(reports,null,2));await ctx.close();
  }}finally{await b.close();}
 }
 if(reports.length!==6||reports.some(x=>x.status!=='PASS'))process.exitCode=1;
}finally{server.kill();}
