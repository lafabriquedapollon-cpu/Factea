import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {defaultCompany,newDocument,localDate} from '../src/domain/documents.ts';import {parseBackup} from '../src/data/backup.ts';
const releaseSource=fs.readFileSync('src/data/release.ts','utf8'),repositorySource=fs.readFileSync('src/data/repository.ts','utf8');
const RELEASE_DB=releaseSource.match(/export\s+const\s+RELEASE_DB\s*=\s*['"]([^'"]+)['"]/)?.[1];
const DB_VERSION=Number(repositorySource.match(/export\s+const\s+DB_VERSION\s*=\s*(\d+)/)?.[1]);
assert.equal(RELEASE_DB,'facture-pwa-production-r9');assert.equal(DB_VERSION,10);
const engine=process.argv[2],out=process.env.PROOF;fs.mkdirSync(out,{recursive:true});const {chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
const headers=Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json')).headers[0].headers.map(h=>[h.key,h.value]));const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.gz':'application/gzip'};
let root=path.resolve(process.env.BEFORE_DIST),originUnavailable=false,blockedRequests=0;const server=http.createServer((req,res)=>{if(originUnavailable){blockedRequests++;return res.writeHead(503,{'Cache-Control':'no-store'}).end('Origin unavailable for offline qualification')}const u=new URL(req.url,'http://localhost'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return res.writeHead(404).end();res.writeHead(200,{...headers,'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(fs.readFileSync(f))});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,browser=await(engine==='webkit'?webkit:chromium).launch(),errors=[],geometry=[];
const today=localDate(),year=Number(today.slice(0,4)),c={...defaultCompany(year),name:'FACTEA TEST',address:'Adresse test',onboardingCompleted:true};const d=newDocument('FACTURE',20);d.client='Client test';d.object='Facture test';d.lines[0].designation='Article';d.lines[0].unitPriceHT=200;d.status='FINALIZED';d.number='F-'+year+'-001';d.finalizedAt=new Date().toISOString();d.payments=[{id:'p',date:today,amount:100,method:'CASH',note:'',createdAt:new Date().toISOString()}];const e={id:'e',date:today,label:'Achat test',category:'PURCHASE',supplierId:'',supplierName:'',reference:'',status:'RECORDED',totalCents:12005,htCents:10000,payments:[{id:'p2',date:today,amountCents:3005,method:'CASH'}]};const fixture=parseBackup({version:4,company:c,documents:[d],clients:[{id:'c1',name:'Atlas',company:'Atlas',address:'Adresse test',ice:'',ifNumber:'',phone:'',email:'',usageCount:2,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()},{id:'c2',name:'Atlas',company:'Atlas',address:'Adresse bis',ice:'123456789012345',ifNumber:'',phone:'',email:'',usageCount:1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}],catalog:[{id:'a1',designation:'Gants',unit:'Boîte',lastUnitPriceHT:20,vatRate:20,usageCount:3,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}],counters:[],ledger:{version:1,revision:2,suppliers:[],expenses:[e]}});
const fixture5=parseBackup({...fixture,version:5,business:{version:1,profile:{version:1,revision:2,activity:'MIXED',activityDetail:'Tapisserie',stockEnabled:true,classifications:[{articleId:'a1',kind:'PRODUCT_TRACKED'}]},stock:{version:1,revision:2,movements:[{id:'m1',articleId:'a1',designation:'Gants',unit:'Boîte',date:today,kind:'OPENING',quantityMilli:10500,reason:'Inventaire',reversesId:''},{id:'m2',articleId:'a1',designation:'Gants',unit:'Boîte',date:today,kind:'OUT',quantityMilli:2250,reason:'Sortie test',reversesId:''}]}}});

const off=parseBackup({...fixture5,business:{...fixture5.business,profile:{...fixture5.business.profile,stockEnabled:false}}});
const dimensions=process.env.DESKTOP_SMOKE==='1'?[[1024,768]]:[[390,844],[430,844],[768,1024],[1024,768],[1280,800],[1440,900],[1920,1080]];
const report={baseline:process.env.SOURCE,engine,dimensions,observations:[],errors:[],externalRequests:[],scope:'synthetic legacy V5 fixture; browser geometry only; not a production release qualification'};
const btn=(p,n)=>p.getByRole('button',{name:n,exact:true});
const view=(p,n)=>p.locator('.app-shell.view-'+n);
const home=async p=>{await p.goto(origin);await view(p,'home').waitFor();await p.getByRole('heading',{name:'Tableau de bord',exact:true}).waitFor();await p.locator('.emerald-finance[aria-busy="false"]').waitFor()};
const snapshot=async p=>await p.evaluate(async({name,version})=>{const req=indexedDB.open(name,version);const db=await new Promise((r,j)=>{req.onsuccess=()=>r(req.result);req.onerror=()=>j(req.error);req.onupgradeneeded=()=>{req.transaction.abort();j(Error('Unexpected upgrade'))}});try{const names=['documents','settings','counters','clients','catalog'];const tx=db.transaction(names,'readonly');return await Promise.all(names.map(n=>new Promise((r,j)=>{const a=tx.objectStore(n).getAll(),b=tx.objectStore(n).getAllKeys();let pending=2;const done=()=>{if(--pending===0)r([n,b.result,a.result])};a.onsuccess=done;b.onsuccess=done;a.onerror=b.onerror=()=>j(a.error||b.error)})))}finally{db.close()}},{name:RELEASE_DB,version:DB_VERSION});
const capture=async(p,label,dim)=>{
 await p.evaluate(()=>scrollTo(0,0));
 const geom=await p.evaluate(()=>{const r=(q)=>{const e=document.querySelector(q);if(!e)return null;const v=e.getBoundingClientRect();return {x:v.x,y:v.y,width:v.width,height:v.height,bottom:v.bottom}};return {innerWidth,innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,main:r('.app-shell'),navigation:r('.bottom-nav'),actionBar:r('.action-bar'),finance:r('.emerald-finance'),activeView:document.querySelector('.app-shell')?.className??null,controls:[...document.querySelectorAll('button,input,select,textarea,a[href]')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0}).length}});
 await p.screenshot({path:path.join(out,engine+'-'+dim+'-'+label+'-viewport.png'),animations:'disabled'});
 await p.screenshot({path:path.join(out,engine+'-'+dim+'-'+label+'-full.png'),animations:'disabled',fullPage:true});
 report.observations.push({label,dim,...geom,overflow:geom.scrollWidth>geom.innerWidth+1,mainWidthRatio:geom.main?geom.main.width/geom.innerWidth:null});
};
async function runView(p,dim,label,fn){try{await fn();await capture(p,label,dim)}catch(e){report.errors.push({dim,label,message:String(e).slice(0,1200)});try{await p.screenshot({path:path.join(out,engine+'-'+dim+'-'+label+'-ERROR.png')})}catch{}}}
async function seed(p,b){await p.goto(origin);await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(b))});await p.getByRole('checkbox').check();await btn(p,'Récupérer et ouvrir FACTEA').click();await view(p,'home').waitFor();await p.locator('.emerald-finance[aria-busy="false"]').waitFor()}
try{
 for(const [width,height] of dimensions){
  const dim=width+'x'+height;
  for(const [name,b] of [['enabled',fixture5],['disabled',off]]){
   const c=await browser.newContext({viewport:{width,height},isMobile:width<=768,hasTouch:width<=768,deviceScaleFactor:1,serviceWorkers:'block'});
   await c.route('**/*',r=>{const u=r.request().url();if(u.startsWith(origin+'/')||/^(blob:|data:)/.test(u))return r.continue();report.externalRequests.push({dim,url:u});return r.abort()});
   const p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>report.errors.push({dim,label:'pageerror',message:e.message}));p.on('dialog',d=>d.type()==='beforeunload'?d.accept():d.dismiss());
   try{
    await p.goto(origin);await p.getByRole('heading',{name:'Récupérer votre historique',exact:true}).waitFor();await p.getByLabel('Choisir une sauvegarde JSON').waitFor({state:'attached'});if(name==='enabled')await capture(p,'initial-recovery',dim);
    await seed(p,b);const before=await snapshot(p);
    await capture(p,'home-'+name,dim);
    assert.equal(await btn(p,'Gestion des stocks').count(),name==='enabled'?1:0);
    if(name==='enabled'){
     const steps=[
      ['history',async()=>{await home(p);await btn(p,'Documents').click();await view(p,'history').waitFor()}],
      ['editor-finalized',async()=>{await home(p);await btn(p,'Documents').click();await view(p,'history').waitFor();await p.getByText(d.number,{exact:true}).first().click();await view(p,'editor').waitFor()}],
      ['pdf-preview',async()=>{await home(p);await btn(p,'Documents').click();await view(p,'history').waitFor();await p.getByText(d.number,{exact:true}).first().click();await view(p,'editor').waitFor();await btn(p,'Aperçu PDF').click();await view(p,'preview').waitFor();await p.getByRole('link',{name:'Télécharger PDF',exact:true}).waitFor()}],
      ['editor-draft',async()=>{await home(p);await btn(p,'＋ Créer un document').click();await p.getByRole('dialog',{name:'Nouveau document'}).getByRole('button',{name:'Devis',exact:true}).click();await view(p,'editor').waitFor()}],
      ['directory',async()=>{await home(p);await btn(p,'Clients & catalogue').click();await view(p,'memory').waitFor()}],
      ['settings',async()=>{await home(p);await btn(p,'Réglages').click();await view(p,'settings').waitFor()}],
      ['backup',async()=>{await home(p);await btn(p,'Réglages').click();await p.getByText('Sauvegardes et restauration',{exact:true}).click();await p.getByRole('button',{name:'Exporter la sauvegarde',exact:true}).waitFor()}],
      ['modules',async()=>{await home(p);await btn(p,'Réglages').click();await p.getByText('Activité et modules',{exact:true}).click();await btn(p,'Gérer mes modules').click();await view(p,'modules').waitFor()}],
      ['finance',async()=>{await home(p);await btn(p,'Pilotage financier').click();await view(p,'treasury').waitFor()}],
      ['expenses',async()=>{await home(p);await btn(p,'Dépenses & fournisseurs').click();await view(p,'expenses').waitFor()}],
      ['stock',async()=>{await home(p);await btn(p,'Gestion des stocks').click();await view(p,'stock').waitFor()}],
      ['assistant',async()=>{await home(p);await btn(p,'Assistant FACTEA').click();await view(p,'assistant').waitFor()}]
     ];
     for(const [label,fn] of steps)await runView(p,dim,label,fn);
    }
    await home(p);const after=await snapshot(p);assert.deepEqual(after,before,'Navigation and unsaved draft must not change the five stores');
   }catch(e){report.errors.push({dim,label:name,message:String(e).slice(0,1500)})}finally{await c.close()}
  }
 }
}finally{await browser.close();await new Promise(r=>server.close(r));fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2))}
console.log(JSON.stringify({engine,source:report.baseline,observations:report.observations.length,overflow:report.observations.filter(x=>x.overflow).map(x=>[x.dim,x.label]),errors:report.errors,external:report.externalRequests.length}));
if(report.errors.length||report.externalRequests.length||report.observations.length!==dimensions.length*15)process.exitCode=1;
