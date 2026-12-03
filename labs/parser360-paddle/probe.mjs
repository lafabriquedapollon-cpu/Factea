import {chromium,webkit} from 'playwright';import {spawn} from 'node:child_process';import {mkdirSync,writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const origin='http://127.0.0.1:4179',server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4179','--strictPort'],{stdio:'inherit'});
// Frozen independently of inference; exact strings, no numeric coercion.
const cases=[
 ['n01','62 400,00','number'],['n02','2,626.50','number'],['n03','0,05','number'],['n04','12.5','number'],['n05','00128','number'],['n06','1184.04','number'],['n07','7 777,77','number'],['n08','-125,80','number'],['n09','20%','number'],['n10','1.000,00','number'],['n11','3 020.10','number'],['n12','95,640.00','number'],
 ['t01','TOTAL TTC','label'],['t02','Quantité','label'],['t03','Prix unitaire HT','label'],['t04','Bon de commande','label'],['t05','Tissu écru','label'],['t06','MAD','label'],['t07','Réf. BC-042','label'],['b01','','blank']
].map(([id,expected,kind],i)=>({id,expected,kind,font:i%3===0?'Arial':i%3===1?'Liberation Serif':'Liberation Mono',px:i%2===0?36:26}));
mkdirSync('proof',{recursive:true});writeFileSync('proof/fixtures.json',JSON.stringify(cases,null,2));
const reports=[];
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin+'/probe.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 for(const [engine,kind] of [['chromium',chromium],['webkit',webkit]]){
  const r={engine,external:[],errors:[],cases:[]};let browser;
  try{
   browser=await kind.launch({headless:true});const ctx=await browser.newContext({serviceWorkers:'block'});
   await ctx.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/')||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();r.external.push(u);return route.abort();});
   const page=await ctx.newPage();page.on('pageerror',e=>r.errors.push(String(e.stack||e)));
   await page.goto(origin+'/probe.html');await page.locator('#result').filter({hasText:'READY'}).waitFor({timeout:30000});
   r.init=await page.evaluate(()=>window.initRec());
   for(const f of cases){
    // Rasterize separately, then send only image bytes to the recognizer.
    const png=await page.evaluate(({expected,font,px})=>{
     const cv=document.createElement('canvas');const g=cv.getContext('2d');g.font=px+'px '+font;const m=g.measureText(expected);cv.width=Math.max(48,Math.ceil(m.width+16));cv.height=px+14;
     g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.fillStyle='#111';g.font=px+'px '+font;g.textBaseline='middle';g.fillText(expected,8,cv.height/2);return cv.toDataURL('image/png');
    },f);
    const actual=await page.evaluate(p=>window.recognize(p),png);
    const row={...f,sha256:createHash('sha256').update(Buffer.from(png.split(',')[1],'base64')).digest('hex'),...actual,exact:actual.text===f.expected};
    r.cases.push(row);console.log('P360_REC_CASE',JSON.stringify({engine,...row}));
   }
   r.violations=await page.evaluate(()=>window.finishRec());
  }catch(e){r.failure=String(e);}
  finally{await browser?.close();r.numeric=r.cases.filter(x=>x.kind==='number'&&x.exact).length;r.exact=r.cases.filter(x=>x.exact).length;reports.push(r);writeFileSync('proof/recognition.json',JSON.stringify(reports,null,2));console.log('P360_REC_SUMMARY',JSON.stringify({engine,exact:r.exact,numeric:r.numeric,count:r.cases.length,failure:r.failure,external:r.external,errors:r.errors,violations:r.violations}));}
 }
 if(reports.length!==2||reports.some(r=>r.failure||r.external.length||r.errors.length||r.violations?.length||r.cases.length!==cases.length||r.exact!==cases.length))process.exitCode=1;
}finally{server.kill();}
