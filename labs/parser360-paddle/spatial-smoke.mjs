import {chromium,webkit} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const origin='http://127.0.0.1:4179',server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4179','--strictPort'],{stdio:'inherit'});
const cases=[
 {id:'single',scale:1,rows:[['123456789012','Table A']],expected:'REVIEW_CANDIDATE'},
 {id:'double-hires',scale:2,rows:[['012345678901','Bureau B'],['012345678901','Chaise C']],expected:'REVIEW_CANDIDATE'},
 {id:'missing-reference',scale:1,rows:[['','Lampe D']],expected:'REVIEW_REQUIRED'},
 {id:'unknown-header',scale:1,rows:[['987654321098','Armoire E']],unknown:true,expected:'REVIEW_REQUIRED'}
];
mkdirSync('proof',{recursive:true});const reports=[];
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin+'/probe.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 for(const [engine,kind] of [['chromium',chromium],['webkit',webkit]]){
  const r={engine,external:[],errors:[],cases:[]};let browser;
  try{
   browser=await kind.launch({headless:true});const ctx=await browser.newContext({serviceWorkers:'block'});
   await ctx.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/')||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();r.external.push(u);return route.abort();});
   const page=await ctx.newPage();page.on('pageerror',e=>r.errors.push(String(e.stack||e)));await page.goto(origin+'/probe.html');await page.locator('#result').filter({hasText:'READY'}).waitFor({timeout:30000});r.init=await page.evaluate(()=>window.initPage());
   for(const f of cases){
    const png=await page.evaluate(f=>{
     const cv=document.createElement('canvas');cv.width=1000*f.scale;cv.height=730*f.scale;const g=cv.getContext('2d');g.scale(f.scale,f.scale);g.fillStyle='white';g.fillRect(0,0,1000,730);g.fillStyle='#111';g.font='26px Arial';g.textBaseline='middle';
     const heads=[f.unknown?'Code':'Article','Désignation','Unité com.','Quantité'];heads.forEach((t,i)=>g.fillText(t,[45,335,665,850][i],65));
     f.rows.forEach(([ref,label],i)=>{const y=125+i*60;[ref,label,'PIE','2'].forEach((t,j)=>g.fillText(t,[45,335,665,850][j],y));});
     g.fillText('Sous-total',335,125+f.rows.length*60+12);
     g.strokeStyle='#777';g.lineWidth=1.5;for(const x of [25,310,640,825,980]){g.beginPath();g.moveTo(x,30);g.lineTo(x,680);g.stroke();}
     for(const y of [30,95,680]){g.beginPath();g.moveTo(25,y);g.lineTo(980,y);g.stroke();}
     return cv.toDataURL('image/png');
    },f);
    const bytes=Buffer.from(png.split(',')[1],'base64');writeFileSync('proof/spatial-'+engine+'-'+f.id+'.png',bytes);
    const a=await page.evaluate(p=>window.readRuledDesignations(p),png);
    const rows=a.designations.rows?.map(x=>[x.reference,x.descriptionLines.join(' ')]);
    const positive=f.expected==='REVIEW_CANDIDATE';
    const resizeOK=f.scale===1||a.dimensions?.detection[0]<a.dimensions?.original[0];
    const exact=a.status==='REVIEW_REQUIRED'&&a.designations.status===f.expected&&(!positive||JSON.stringify(rows)===JSON.stringify(f.rows))&&resizeOK;
    const row={id:f.id,sha256:createHash('sha256').update(bytes).digest('hex'),expected:f.expected,expectedRows:f.rows,actual:a,exact};r.cases.push(row);console.log('P360_SPATIAL_CASE',JSON.stringify({engine,id:f.id,exact,status:a.designations.status,reason:a.designations.reason,rows,dimensions:a.dimensions,baseRows:a.baseRows}));
   }
   r.violations=await page.evaluate(()=>window.finishPage());
  }catch(e){r.failure=String(e);}
  finally{await browser?.close();r.exact=r.cases.filter(c=>c.exact).length;reports.push(r);writeFileSync('proof/spatial-results.json',JSON.stringify(reports,null,2));console.log('P360_SPATIAL_SUMMARY',JSON.stringify({engine,exact:r.exact,count:r.cases.length,failure:r.failure,external:r.external,errors:r.errors,violations:r.violations}));}
 }
 if(reports.length!==2||reports.some(r=>r.failure||r.external.length||r.errors.length||r.violations?.length||r.cases.length!==cases.length||r.exact!==cases.length))process.exitCode=1;
}finally{server.kill();}
