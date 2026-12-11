import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,writeFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const repo=process.cwd(),base=resolve(process.env.OS_EVIDENCE),old=resolve(process.env.OS_OLD_BUILD),next=resolve(process.env.OS_NEW_BUILD);
const engine=process.argv[2],origin='http://127.0.0.1:4193';assert.ok(['chromium','webkit'].includes(engine));
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),{jsPDF}=createRequire(resolve(repo,'package.json'))('jspdf');
const xlsx=await import(pathToFileURL(resolve(repo,'public/vendor/xlsx-YQ4lDkt_.js')).href);
const headers=Object.fromEntries(JSON.parse(await readFile(resolve(repo,'vercel.json'),'utf8')).headers[0].headers.map(h=>[h.key,h.value]));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
let root=old,unavailable=false;
const server=createServer(async(req,res)=>{try{if(unavailable){res.writeHead(503);res.end();return;}if(!['GET','HEAD'].includes(req.method))throw Error('METHOD');const u=new URL(req.url,origin),p=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+sep)||!(await stat(p)).isFile())throw Error('PATH');const b=await readFile(p);res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]??'application/octet-stream','Content-Length':b.length,'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:b);}catch{res.writeHead(404);res.end();}});
const manifest=async root=>JSON.parse(await readFile(resolve(root,'precache.json'),'utf8')),oldM=await manifest(old),newM=await manifest(next);
const retired=p=>p.startsWith('/ocr/')||p==='/vendor/tesseract.esm.min.js';
const size=async(root,m)=>{let bytes=0,gzip=0;for(const f of m.manifest){const b=await readFile(resolve(root,'.'+f.url));assert.equal(createHash('sha256').update(b).digest('hex'),f.sha256);bytes+=b.length;gzip+=gzipSync(b).length;}return {cache:m.cache,count:m.manifest.length,bytes,gzip};};
const beforeSize=await size(old,oldM),afterSize=await size(next,newM);assert.equal(oldM.manifest.filter(f=>retired(f.url)).length,13);assert.ok(newM.manifest.every(f=>!retired(f.url)));assert.ok(afterSize.bytes<=5560127*1.05);assert.ok(afterSize.bytes<=beforeSize.bytes*1.05);
const raw=page=>page.evaluate(async()=>{const db=await new Promise((ok,bad)=>{const r=indexedDB.open('facture-pwa-production-r9');r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});try{const stores=Array.from(db.objectStoreNames).sort();return await new Promise((ok,bad)=>{const t=db.transaction(stores,'readonly'),q=stores.map(n=>[n,t.objectStore(n).getAllKeys(),t.objectStore(n).getAll()]);t.oncomplete=()=>ok(JSON.stringify({version:db.version,rows:q.map(([n,k,v])=>[n,k.result,v.result])},(_k,v)=>v instanceof Uint8Array?{bytes:Array.from(v)}:v instanceof ArrayBuffer?{bytes:Array.from(new Uint8Array(v))}:v));t.onabort=()=>bad(t.error)});}finally{db.close()}});
const cacheCheck=async(page,m)=>page.evaluate(async m=>{const c=await caches.open(m.cache);for(const f of m.manifest){const r=await c.match(f.url);if(!r)throw Error('Missing '+f.url);const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');if(h!==f.sha256)throw Error('Hash mismatch '+f.url);}return (await c.keys()).length;},m);
await mkdir(base,{recursive:true});
const report={engine,beforeSize,afterSize,dropPercent:100*(1-afterSize.bytes/beforeSize.bytes),views:[]};let browser;
await new Promise((ok,bad)=>{server.once('error',bad);server.listen(4193,'127.0.0.1',ok)});
try{browser=await pw[engine].launch();
for(const [view,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]){
 root=old;unavailable=false;const ctx=await browser.newContext({viewport,acceptDownloads:true}),page=await ctx.newPage(),errors=[],external=[],requests=[],row={view,viewport,shots:[]};report.views.push(row);
 page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(String(e)));ctx.on('request',r=>{requests.push(r.url());if(!r.url().startsWith(origin+'/'))external.push(r.url())});
 const heading=n=>page.getByRole('heading',{name:n,exact:true}).waitFor(),click=n=>page.getByRole('button',{name:n,exact:true}).click(),picker=page.getByLabel('Document à importer'),cta=page.getByRole('button',{name:'Créer le devis',exact:true});
 const goImport=async()=>{await heading('Tableau de bord');await page.getByRole('button',{name:/Créer un document/}).click();await page.getByRole('dialog',{name:'Nouveau document'}).getByRole('button',{name:'Importer un devis',exact:true}).click();await heading('Importer un devis');};
 const shot=async stage=>{const g=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight}));assert.ok(g.scrollWidth<=g.width+1,stage+' overflow');await page.screenshot({path:resolve(base,view+'-'+stage+'.png'),fullPage:true,animations:'disabled'});row.shots.push({stage,...g});};
 try{
 await page.goto(origin+'/');await heading('Récupérer votre historique');await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});assert.equal(await cacheCheck(page,oldM),oldM.manifest.length);
 const fixture=process.env[view==='mobile'?'OS_V15_MOBILE':'OS_V15_DESKTOP'];
 await page.getByLabel('Choisir une copie V15').setInputFiles(fixture);await page.getByLabel('Phrase secrète de la copie').fill('synthetic-production-release');await click('Vérifier la copie V15');await page.getByRole('checkbox').check();await click('Récupérer et ouvrir FACTEA');await heading('Tableau de bord');await page.locator('.r17-finance[aria-busy=false]').waitFor();const before=await raw(page);assert.equal(JSON.parse(before).version,16);assert.equal(JSON.parse(before).rows.length,7);

 await shot('BEFORE-home');const baselineHeight=row.shots.at(-1).scrollHeight;
 const reloadTimes=async ready=>{const times=[];for(let i=0;i<3;i++){const t=performance.now();await page.reload();await ready();times.push(Math.round(performance.now()-t));}return times;};
 row.beforeReloadMs=await reloadTimes(async()=>{await heading('Tableau de bord');await page.locator('.r17-finance[aria-busy=false]').waitFor();});
 assert.equal(await page.getByRole('button',{name:'Changer d’application',exact:true}).count(),0);
 await click('Assistant FACTEA');await heading('Assistant FACTEA');await click('Smart Calculator · simulation');await heading('Choisir un modèle');await shot('BEFORE-calculator');await click('Retour à l’assistant');await heading('Assistant FACTEA');await click('Retour');await heading('Tableau de bord');assert.equal(await raw(page),before);
 await page.evaluate(()=>{window.__beforeController=navigator.serviceWorker.controller;});root=next;
 await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration('/');await r.update()});await page.waitForFunction(()=>navigator.serviceWorker.controller&&navigator.serviceWorker.controller!==window.__beforeController,{},{timeout:30000});
 const launcher=async()=>{await heading('Mon espace de travail');await page.locator('.os-home[aria-busy=false]').waitFor();};
 const open=id=>page.locator('[data-os-module="'+id+'"]').click();
 const home=async()=>{await page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Accueil',exact:true}).click();await launcher();};
 const checkDB=async()=>assert.equal(await raw(page),before);
 await page.reload();await launcher();await checkDB();assert.equal(await cacheCheck(page,newM),newM.manifest.length);
 const cachesAfter=await page.evaluate(async()=>{const out=[];for(const name of await caches.keys()){const c=await caches.open(name);out.push({name,paths:(await c.keys()).map(r=>new URL(r.url).pathname).sort()})}return out});
 assert.ok(cachesAfter.every(c=>c.paths.every(p=>!retired(p))));const previous=cachesAfter.find(c=>c.name===oldM.cache);assert.ok(previous);assert.deepEqual(previous.paths,oldM.manifest.map(f=>f.url).filter(p=>!retired(p)).sort());row.cacheMigration=true;
 row.afterReloadMs=await reloadTimes(launcher);row.reloadMedianRatio=[...row.afterReloadMs].sort((a,b)=>a-b)[1]/Math.max(1,[...row.beforeReloadMs].sort((a,b)=>a-b)[1]);
 await checkDB();await shot('AFTER-home');const afterHeight=row.shots.at(-1).scrollHeight;
 const geometry=await page.evaluate(()=>{const nav=document.querySelector('.bottom-nav'),rail=document.querySelector('.os-sidebar');const visible=e=>!!e&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().height>0;const navVisible=visible(nav),limit=navVisible?nav.getBoundingClientRect().top:innerHeight;return {navVisible,railVisible:visible(rail),visibleTiles:[...document.querySelectorAll('[data-os-module]')].filter(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=limit}).length};});
 const tileStyle=await page.locator('.os-tile').first().evaluate(e=>({minHeight:parseFloat(getComputedStyle(e).minHeight),columns:getComputedStyle(e).gridTemplateColumns,chevron:getComputedStyle(e.querySelector('.os-chevron')).display}));
 row.density={baselineHeight,afterHeight,...geometry,tileStyle};
 assert.equal(tileStyle.minHeight,view==='mobile'?74:90,'compact CSS must be applied');assert.equal(tileStyle.chevron,'none');
 assert.equal(geometry.navVisible,view==='mobile','bottom navigation visibility');assert.equal(geometry.railVisible,view==='desktop','desktop rail visibility');assert.ok(geometry.visibleTiles>=6,JSON.stringify(geometry));
 assert.ok(afterHeight<=(view==='mobile'?1050:960),'preserve OS-02C2 compact height budget '+afterHeight);
 assert.match(await page.locator('[data-os-receivable]').innerText(),/360[,.]00\s*MAD/);assert.equal(await page.locator('[data-os-drafts]').innerText(),'0');assert.equal(await page.locator('.os-header .os-settings').count(),0);
 const switcher=page.getByRole('button',{name:'Changer d’application',exact:true}),dialog=page.getByRole('dialog',{name:'Sélecteur d’applications'}),filter=dialog.getByRole('textbox',{name:'Filtrer les applications'});
 await switcher.click();await dialog.waitFor();assert.equal(await dialog.locator('[data-os-switch="documents"]').count(),0);await shot('switcher');
 await filter.fill('tresorerie');assert.equal(await dialog.locator('[data-os-switch]').count(),1);assert.equal(await dialog.locator('[data-os-switch="finance"]').count(),1);await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.equal(await switcher.evaluate(e=>document.activeElement===e),true);
 await switcher.click();await filter.fill('inexistant');await dialog.getByText('Aucune application active correspondante.').waitFor();await dialog.getByRole('button',{name:'Fermer le sélecteur'}).click();await dialog.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Ouvrir la gestion commerciale, reste à encaisser',exact:true}).click();await heading('Tableau de bord');await page.locator('.r17-finance[aria-busy=false]').waitFor();await home();await checkDB();
 if(view==='desktop'){await page.locator('.os-sidebar').getByRole('button',{name:'Répertoire',exact:true}).click();await page.locator('.view-memory').waitFor();await home();await checkDB();}
 const targets=await page.locator('.os-home button:visible').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height}}));assert.ok(targets.every(x=>x.w>=44&&x.h>=44),'touch targets');
 await page.getByText('Catalogue des modules',{exact:false}).first().click();assert.equal(await page.locator('[data-os-catalogue="documents"] .os-state').innerText(),'À venir');assert.equal(await page.locator('[data-os-module="documents"]').count(),0);await shot('catalogue');
 await click('Personnaliser');await click('Favori Gestion commerciale');await click('Masquer Contacts');await click('Monter Smart Calculator');await shot('preferences');await click('Terminer');
 assert.equal(await page.locator('[data-os-module="commercial"]').count(),1);assert.equal(await page.locator('[data-os-module="contacts"]').count(),0);await switcher.click();assert.equal(await dialog.locator('[data-os-switch="contacts"]').count(),1);await dialog.getByRole('button',{name:'Fermer le sélecteur'}).click();await checkDB();
 await page.reload();await launcher();assert.equal(await page.locator('[data-os-module="contacts"]').count(),0);assert.equal(await page.locator('.os-grid').first().locator('[data-os-module="commercial"]').count(),1);await checkDB();
 await click('Personnaliser');await click('Réinitialiser l’affichage');await click('Terminer');assert.equal(await page.locator('[data-os-module="contacts"]').count(),1);
 await open('commercial');await heading('Tableau de bord');await page.locator('.r17-finance[aria-busy=false]').waitFor();await shot('commercial');await switcher.click();await dialog.locator('[data-os-switch="contacts"]').click();await page.locator('.view-memory').waitFor();assert.equal(await switcher.count(),0);await home();await open('commercial');await heading('Tableau de bord');await goImport();assert.equal(await switcher.count(),0);assert.equal(await picker.getAttribute('accept'),'.pdf,.xlsx,.xls,.csv,.docx,.txt');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPZ0AAAAASUVORK5CYII=','base64');
 const refuse=async(file,re)=>{await picker.setInputFiles(file);const e=page.getByRole('alert').filter({hasText:re});await e.waitFor();assert.match(await e.innerText(),re);assert.equal(await cta.count(),0);assert.equal(await raw(page),before);};
 await refuse({name:'image.png',mimeType:'image/png',buffer:png},/Images.*non prises en charge/i);await shot('image-refused');
 const scanned=new jsPDF(),scanImage=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=120;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,300,120);x.fillStyle='black';x.fillText('Facture scannee 120 MAD',15,50);return c.toDataURL('image/png');});
 scanned.addImage(scanImage,'PNG',10,10,100,40);await refuse({name:'scan.pdf',mimeType:'application/pdf',buffer:Buffer.from(scanned.output('arraybuffer'))},/page 1.*sans texte/i);await shot('scan-refused');
 const mixed=new jsPDF();mixed.text('Document test avec texte',10,10);mixed.addPage();mixed.addImage(scanImage,'PNG',10,10,100,40);await refuse({name:'mixte.pdf',mimeType:'application/pdf',buffer:Buffer.from(mixed.output('arraybuffer'))},/page 2.*sans texte/i);
 for(const f of ['mixed-onepage.pdf','mixed.xlsx','mixed.docx']){await picker.setInputFiles(resolve(repo,'fixtures/p0b',f));await cta.waitFor();assert.ok(await cta.isEnabled(),f);assert.equal(await raw(page),before);await shot(f.split('.').at(-1)+'-valid');}
 const book=xlsx.read(await readFile(resolve(repo,'fixtures/p0b/mixed.xlsx')),{type:'array',cellDates:true}),sheet=book.Sheets[book.SheetNames[0]];
 const generated=[{name:'structured.csv',mimeType:'text/csv',buffer:Buffer.from(xlsx.utils.sheet_to_csv(sheet,{FS:';',RS:'\n'}),'utf8')},{name:'structured.txt',mimeType:'text/plain',buffer:Buffer.from(xlsx.utils.sheet_to_csv(sheet,{FS:'\t',RS:'\n'}),'utf8')},{name:'structured.xls',mimeType:'application/vnd.ms-excel',buffer:Buffer.from(xlsx.write(book,{type:'buffer',bookType:'biff8'}))}];
 for(const file of generated){await picker.setInputFiles(file);await cta.waitFor();await page.locator('.import-progress').waitFor({state:'hidden'});assert.ok(await cta.isEnabled(),file.name);assert.equal(await raw(page),before);await shot(file.name.split('.').at(-1)+'-valid');}
 await picker.setInputFiles(resolve(repo,'fixtures/p0b/wrong-total.pdf'));await cta.waitFor();assert.ok(await cta.isDisabled());assert.equal(await raw(page),before);

 row.formats=['PDF','XLSX','DOCX','CSV','TXT','XLS'];row.refusals=['image','scan','mixed scan','wrong total'];
 await click('Retour');await heading('Tableau de bord');await home();await checkDB();
 // Open each currently active module from the launcher. Reload only consultation screens without editing.
 const routeNames={commercial:'home',projects:'projects','smart-calculator':'calculator',stock:'stock',finance:'treasury',expenses:'expenses',profitability:'profitability',contracts:'contracts',contacts:'memory',assistant:'assistant',agenda:'agenda'};
 const activeIds=await page.locator('[data-os-module]').evaluateAll(els=>els.map(e=>e.getAttribute('data-os-module')));
 row.activeRoutes=[];row.inactiveRoutes=Object.keys(routeNames).filter(id=>!activeIds.includes(id));
 for(const id of activeIds){assert.ok(routeNames[id],id);await open(id);await page.locator('main.view-'+routeNames[id]).waitFor();await page.reload();await launcher();await checkDB();row.activeRoutes.push(id);}
 const openManager=async()=>{await page.locator('.os-quick').getByRole('button',{name:'Gérer mes modules'}).click();await heading('Mes modules');};
 await openManager();const sw=page.getByRole('switch',{name:'Assistant',exact:true});await sw.waitFor();
 if(await sw.getAttribute('aria-checked')==='false'){await sw.click();await page.waitForFunction(()=>document.querySelector('[role=switch][aria-label="Assistant"]')?.getAttribute('aria-checked')==='true');}
 page.once('dialog',d=>d.accept());await sw.click();await page.waitForFunction(()=>document.querySelector('[role=switch][aria-label="Assistant"]')?.getAttribute('aria-checked')==='false');await click('Retour');await launcher();assert.equal(await page.locator('[data-os-module="assistant"]').count(),0);assert.equal(await page.locator('[data-os-module="smart-calculator"]').count(),1);await switcher.click();assert.equal(await dialog.locator('[data-os-switch="assistant"]').count(),0);await dialog.locator('[data-os-switch="smart-calculator"]').click();await heading('Choisir un modèle');assert.equal(await page.locator('.view-calculator [data-sc-lab]').count(),1);assert.equal(await switcher.count(),0);await shot('AFTER-calculator');await click('Retour à FACTEA');await launcher();
 await openManager();await sw.click();await page.waitForFunction(()=>document.querySelector('[role=switch][aria-label="Assistant"]')?.getAttribute('aria-checked')==='true');await click('Retour');await launcher();await open('smart-calculator');await heading('Choisir un modèle');await shot('direct-calculator');await click('Retour à FACTEA');await launcher();await open('assistant');await heading('Assistant FACTEA');await click('Smart Calculator · simulation');await heading('Choisir un modèle');await click('Retour à l’assistant');await heading('Assistant FACTEA');await click('Retour');await launcher();
 await page.reload();await launcher();const changed=JSON.parse(await raw(page)),original=JSON.parse(before);assert.deepEqual(changed.rows.filter(r=>r[0]!=='settings'),original.rows.filter(r=>r[0]!=='settings'));const withoutModules=r=>{const t=r.rows.find(r=>r[0]==='settings');return t[1].map((k,i)=>[k,t[2][i]]).filter(([k])=>k!=='r18-module-settings-v1')};assert.deepEqual(withoutModules(changed),withoutModules(original));
 await openManager();page.once('dialog',d=>d.accept());await sw.click();await page.waitForFunction(()=>document.querySelector('[role=switch][aria-label="Assistant"]')?.getAttribute('aria-checked')==='false');await click('Retour');await launcher();
 unavailable=true;await page.reload();await launcher();await shot('offline-home');
 const preWrite=JSON.parse(await raw(page));await open('smart-calculator');await heading('Choisir un modèle');const resume=page.locator('[data-sc-resume-id]').first();await resume.waitFor();const id=await resume.getAttribute('data-sc-resume-id');assert.ok(id);await resume.click();const price=page.getByLabel('Prix central HT / kg',{exact:true});await price.waitFor();assert.equal(await price.inputValue(),'240');await price.fill('241');await click('Retour à FACTEA');await launcher();
 await page.reload();await launcher();assert.equal(await page.locator('[data-os-module="assistant"]').count(),0);await open('smart-calculator');await heading('Choisir un modèle');await page.locator('[data-sc-resume-id="'+id+'"]').click();await price.waitFor();assert.equal(await price.inputValue(),'241');await shot('offline-saved-calculator');await click('Retour à FACTEA');await launcher();const postWrite=JSON.parse(await raw(page));assert.equal(postWrite.version,16);assert.deepEqual(postWrite.rows.filter(r=>r[0]!=='smartCalculations'),preWrite.rows.filter(r=>r[0]!=='smartCalculations'));assert.notDeepEqual(postWrite.rows.find(r=>r[0]==='smartCalculations'),preWrite.rows.find(r=>r[0]==='smartCalculations'));row.independentSaved=true;assert.equal(await page.locator('[data-os-module="smart-calculator"]').count(),1);
 // Offline PDF import on the actual upgraded installation; no write.
 await open('commercial');await heading('Tableau de bord');await goImport();await picker.setInputFiles(resolve(repo,'fixtures/p0b/mixed-onepage.pdf'));await cta.waitFor();assert.ok(await cta.isEnabled());assert.equal(await raw(page),JSON.stringify(postWrite));await shot('offline-pdf');await click('Retour');await heading('Tableau de bord');await home();
 // Encrypt the post-mutation state and recover it in a clean browser context.
 if(view==='mobile')await page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Réglages',exact:true}).click();else await page.locator('.os-sidebar').getByRole('button',{name:"Réglages de l'espace",exact:true}).click();await page.getByText('Sauvegardes et restauration',{exact:true}).click();await heading('Sauvegarde locale');await click('Exporter une copie chiffrée');await page.getByLabel('Nouvelle phrase secrète',{exact:true}).fill('synthetic-production-release');await page.getByLabel('Confirmer la phrase secrète',{exact:true}).fill('synthetic-production-release');const download=page.waitForEvent('download');await click('Créer la sauvegarde chiffrée');const file=await download;await file.saveAs(resolve(base,view+'-new-v15.factea'));await page.getByText('Copie chiffrée V15 créée et déchiffrement vérifié.',{exact:true}).waitFor();assert.equal(await raw(page),JSON.stringify(postWrite));
 const fresh=await browser.newContext({viewport});try{unavailable=false;const fp=await fresh.newPage();fp.on('pageerror',e=>errors.push(String(e)));fresh.on('request',r=>{if(!r.url().startsWith(origin+'/'))external.push(r.url())});await fp.goto(origin+'/');await fp.getByRole('heading',{name:'Récupérer votre historique',exact:true}).waitFor();await fp.getByRole('link',{name:'Ouvrir le mode secours',exact:true}).click();await fp.getByRole('heading',{name:'Récupérer une copie',exact:true}).waitFor();await fp.getByLabel('Choisir une copie V15').setInputFiles(resolve(base,view+'-new-v15.factea'));await fp.getByLabel('Phrase secrète de la copie').fill('synthetic-production-release');await fp.getByRole('button',{name:'Vérifier la copie',exact:true}).click();await fp.getByText(/Copie V15 authentifiée :/).waitFor();assert.deepEqual(await fp.evaluate(()=>indexedDB.databases()),[]);await fp.getByRole('link',{name:'Accéder à FACTEA pour restaurer',exact:true}).click();await fp.getByRole('heading',{name:'Récupérer votre historique',exact:true}).waitFor();await fp.getByLabel('Choisir une copie V15').setInputFiles(resolve(base,view+'-new-v15.factea'));await fp.getByLabel('Phrase secrète de la copie').fill('synthetic-production-release');await fp.getByRole('button',{name:'Vérifier la copie V15',exact:true}).click();await fp.getByRole('checkbox').check();await fp.getByRole('button',{name:'Récupérer et ouvrir FACTEA',exact:true}).click();await fp.locator('.os-home[aria-busy=false]').waitFor();assert.equal(await raw(fp),JSON.stringify(postWrite));assert.equal(await fp.locator('[data-os-module="assistant"]').count(),0);await fp.locator('[data-os-module="smart-calculator"]').click();await fp.getByRole('heading',{name:'Choisir un modèle',exact:true}).waitFor();await fp.locator('[data-sc-resume-id="'+id+'"]').click();assert.equal(await fp.getByLabel('Prix central HT / kg',{exact:true}).inputValue(),'241');row.v15Roundtrip=true;}finally{await fresh.close();}

 // Complement the integrated fixture: exercise each previously inactive module through the real manager.
 // This uses the same synthetic installation after the V15 roundtrip; only declared registry settings may change.
 unavailable=false;await page.reload();await launcher();
 const moduleBefore=JSON.parse(await raw(page));
 const controls=[['stock','Stock','stock','Gestion des stocks'],['projects','Dossiers','projects','Dossiers et projets'],['profitability','Rentabilité','profitability','Rentabilité HT'],['contracts','Contrats','contracts','Contrats et échéances']];
 row.supplementalModules=[];
 for(const [module,label,route,title] of controls){
   const tile=page.locator('[data-os-module="'+module+'"]');
   assert.equal(await tile.count(),0,module+' must initially be off');
   await openManager();
   const control=page.getByRole('switch',{name:label,exact:true});
   if(module==='stock'&&await page.getByRole('button',{name:'Configurer le module Stock',exact:true}).count()){
     await click('Configurer le module Stock');await heading('Personnaliser FACTEA');
     await page.getByRole('radio',{name:'Activité mixte',exact:true}).check();await click('Continuer');
     await page.getByRole('radio',{name:/Activer la gestion des stocks/}).check();await click('Enregistrer mon activité');await heading('Mes modules');
   }else{await control.waitFor();assert.equal(await control.getAttribute('aria-checked'),'false');await control.click();}
   await page.waitForFunction(label=>[...document.querySelectorAll('[role=switch]')].some(e=>e.getAttribute('aria-label')===label&&e.getAttribute('aria-checked')==='true'&&!e.disabled),label);
   await click('Retour');await launcher();await tile.waitFor();await page.reload();await launcher();await tile.waitFor();
   await open(module);await page.locator('main.view-'+route).waitFor();await heading(title);assert.equal(await switcher.count(),0);await shot('module-'+module);
   await page.reload();await launcher();await openManager();await control.waitFor();assert.equal(await control.getAttribute('aria-checked'),'true');
   page.once('dialog',d=>d.accept());await control.click();await page.waitForFunction(label=>[...document.querySelectorAll('[role=switch]')].some(e=>e.getAttribute('aria-label')===label&&e.getAttribute('aria-checked')==='false'&&!e.disabled),label);
   await click('Retour');await launcher();await page.reload();await launcher();assert.equal(await tile.count(),0);
   await switcher.click();assert.equal(await dialog.locator('[data-os-switch="'+module+'"]').count(),0);await dialog.getByRole('button',{name:'Fermer le sélecteur'}).click();
   row.supplementalModules.push({module,activation:true,route:true,deactivation:true,reload:true});
 }
 const moduleAfter=JSON.parse(await raw(page));assert.equal(moduleAfter.version,16);
 assert.deepEqual(moduleAfter.rows.filter(r=>r[0]!=='settings'),moduleBefore.rows.filter(r=>r[0]!=='settings'));
 const allowedSettings=new Set(['r16-business-state-v1','r18-module-settings-v1','r19-projects-v1','r20-costs-v1','r22-contracts-v1']);
 const otherSettings=r=>{const t=r.rows.find(x=>x[0]==='settings');return t[1].map((k,i)=>[k,t[2][i]]).filter(([k])=>!allowedSettings.has(k));};
 assert.deepEqual(otherSettings(moduleAfter),otherSettings(moduleBefore));assert.equal(row.supplementalModules.length,4);
 row.supplementalStoresPreserved=true;
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);row.status='PASS';row.switcher=true;row.preferences=true;row.moduleToggle=true;row.directCalculator=true;row.offline=true;row.db16=true;row.targets=targets.length;
 }catch(e){row.status='FAIL';row.error=String(e);await page.screenshot({path:resolve(base,view+'-failure.png')}).catch(()=>{});}finally{row.errors=errors;row.external=external;await ctx.close();await writeFile(resolve(base,'report.json'),JSON.stringify(report,null,2));}
}
}finally{if(browser)await browser.close();await new Promise(ok=>server.close(ok));}
console.log(JSON.stringify(report));if(report.views.some(r=>r.status!=='PASS'))process.exitCode=1;
