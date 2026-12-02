import {chromium,webkit} from 'playwright';
import {createHash} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import {spawn} from 'node:child_process';
const fixtures=[
 {id:'grid-fr',rows:[['CHAISE','7','185.40','1297.80'],['TABLE','3','420.00','1260.00']],summary:['2557.80','511.56','3069.36']},
 {id:'decimal-fr',rows:[['TISSU','12.5','64.20','802.50'],['LAMPE','2','92.10','184.20']],summary:['986.70','197.34','1184.04']}
];
mkdirSync('proof',{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4179','--strictPort'],{stdio:'inherit'});
const origin='http://127.0.0.1:4179';
const reports=[];
try {
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break;}catch{} await new Promise(r=>setTimeout(r,250));}
 for(const [engine,kind] of [['chromium',chromium],['webkit',webkit]]){
  const report={engine,external:[],errors:[],cases:[]};
  let browser;
  try{
   browser=await kind.launch({headless:true});
   const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:430,height:844}});
   await ctx.route('**/*',async route=>{const u=route.request().url();if(u.startsWith(origin+'/')||u.startsWith('data:')||u.startsWith('blob:'))return route.continue();report.external.push(u);return route.abort();});
   const page=await ctx.newPage();page.on('pageerror',e=>report.errors.push(String(e)));
   await page.goto(origin);
   await page.waitForFunction(()=>window.readyOCR===true,{},{timeout:30000});
   report.init=await page.evaluate(()=>window.initOCR());
   for(const f of fixtures){
    const png=await page.evaluate(f=>{
     const c=document.createElement('canvas');c.width=1000;c.height=530;
     const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#111';g.font='bold 30px Arial';g.fillText('BON DE COMMANDE',40,55);g.font='24px Arial';
     const xx=[40,390,550,730];['ARTICLE','QTE','PRIX HT','MONTANT'].forEach((v,i)=>g.fillText(v,xx[i],128));
     f.rows.forEach((row,j)=>row.forEach((v,i)=>g.fillText(v,xx[i],190+j*68)));
     g.strokeStyle='#444';g.lineWidth=2;for(const x of [25,365,525,705,970]){g.beginPath();g.moveTo(x,92);g.lineTo(x,290);g.stroke();}
     for(const y of [92,145,214,290]){g.beginPath();g.moveTo(25,y);g.lineTo(970,y);g.stroke();}
     ['TOTAL HT','TVA','TOTAL TTC'].forEach((v,i)=>{g.fillText(v,560,350+48*i);g.fillText(f.summary[i],765,350+48*i);});
     return c.toDataURL('image/png');
    },f);
    const bytes=Buffer.from(png.split(',')[1],'base64');
    const digest=createHash('sha256').update(bytes).digest('hex');
    const result=await page.evaluate(p=>window.runOCR(p),png);
    const tokens=result.items.flatMap(i=>String(i.text).trim().split(/\s+/)).map(x=>x.replace(',','.'));
    const expected=[...f.rows.flatMap(r=>r.slice(1)),...f.summary];
    const exact=expected.filter(x=>tokens.includes(x)).length;
    report.cases.push({id:f.id,sha256:digest,expected,exact,total:expected.length,...result});
   }
   await page.evaluate(()=>window.finishOCR());
  } catch(e){report.failure=String(e);}
  finally{await browser?.close();reports.push(report);writeFileSync('proof/smoke.json',JSON.stringify(reports,null,2));console.log('P360_PADDLE_SMOKE',JSON.stringify(report));}
 }
 if(reports.some(r=>r.failure||r.external.length||r.errors.length||r.cases.length!==fixtures.length||r.cases.some(c=>!c.items.length)))process.exitCode=1;
}finally{server.kill();}
