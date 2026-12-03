import {chromium,webkit} from 'playwright';import {spawn} from 'node:child_process';import {mkdirSync,writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const origin='http://127.0.0.1:4179',server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4179','--strictPort'],{stdio:'inherit'});
const header=['ARTICLE','QTE','PU','HT'];
const fixtures=[
 {id:'grid',font:'Arial',grid:true,rows:[header,['CHAISE','7','185.40','1297.80'],['TABLE','3','420.00','1260.00'],['HT','2557.80'],['TVA','511.56'],['TTC','3069.36']],status:'REVIEW_CANDIDATE'},
 {id:'no-grid',font:'Liberation Serif',grid:false,rows:[header,['LAMPE','2','92.10','184.20'],['TISSU','5','64.20','321.00'],['HT','505.20'],['TVA','101.04'],['TTC','606.24']],status:'REVIEW_CANDIDATE'},
 {id:'altered',font:'Arial',grid:true,rows:[header,['CHAISE','7','185.40','1297.80'],['TABLE','3','420.00','1260.00'],['HT','2557.80'],['TVA','511.56'],['TTC','3069.39']],status:'REVIEW_REQUIRED'},
 {id:'blank',font:'Arial',grid:false,rows:[],status:'REVIEW_REQUIRED'}
];
mkdirSync('proof',{recursive:true});writeFileSync('proof/page-fixtures.json',JSON.stringify(fixtures,null,2));const reports=[];
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin+'/probe.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 for(const [engine,kind] of [['chromium',chromium],['webkit',webkit]]){
  const r={engine,external:[],errors:[],cases:[]};let browser;
  try{
   browser=await kind.launch({headless:true});const ctx=await browser.newContext({serviceWorkers:'block'});
   await ctx.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/')||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();r.external.push(u);return route.abort();});
   const page=await ctx.newPage();page.on('pageerror',e=>r.errors.push(String(e.stack||e)));await page.goto(origin+'/probe.html');await page.locator('#result').filter({hasText:'READY'}).waitFor({timeout:30000});r.init=await page.evaluate(()=>window.initPage());
   for(const f of fixtures){
    const png=await page.evaluate(f=>{
     const cv=document.createElement('canvas');cv.width=960;cv.height=640;const g=cv.getContext('2d');g.fillStyle='white';g.fillRect(0,0,960,640);g.fillStyle='#111';g.font='30px '+f.font;g.textBaseline='middle';
     const xx=f.grid?[55,340,510,730]:[75,370,550,740];
     f.rows.forEach((row,i)=>{const y=75+i*78;row.forEach((s,j)=>g.fillText(s,row.length===2?(j===0?xx[2]:xx[3]):xx[j],y));});
     if(f.grid){g.strokeStyle='#777';g.lineWidth=1;for(const x of [30,310,480,700,930]){g.beginPath();g.moveTo(x,35);g.lineTo(x,270);g.stroke();}for(const y of [35,114,192,270]){g.beginPath();g.moveTo(30,y);g.lineTo(930,y);g.stroke();}}
     return cv.toDataURL('image/png');
    },f);
    const bytes=Buffer.from(png.split(',')[1],'base64');writeFileSync('proof/'+engine+'-'+f.id+'.png',bytes);
    const actual=await page.evaluate(p=>window.readPage(p),png);
    const row={id:f.id,sha256:createHash('sha256').update(bytes).digest('hex'),expectedRows:f.rows,expectedStatus:f.status,...actual,exact:JSON.stringify(actual.rows)===JSON.stringify(f.rows)&&actual.assessment.status===f.status};
    r.cases.push(row);console.log('P360_PAGE_CASE',JSON.stringify({engine,...row,cells:row.cells.map(({text,x0,y0,x1,y1})=>({text,x0,y0,x1,y1}))}));
   }
   r.violations=await page.evaluate(()=>window.finishPage());
  }catch(e){r.failure=String(e);}
  finally{await browser?.close();r.exact=r.cases.filter(c=>c.exact).length;reports.push(r);writeFileSync('proof/page-results.json',JSON.stringify(reports,null,2));console.log('P360_PAGE_SUMMARY',JSON.stringify({engine,exact:r.exact,count:r.cases.length,failure:r.failure,external:r.external,errors:r.errors,violations:r.violations}));}
 }
 if(reports.length!==2||reports.some(r=>r.failure||r.external.length||r.errors.length||r.violations?.length||r.cases.length!==fixtures.length||r.exact!==fixtures.length))process.exitCode=1;
}finally{server.kill();}
