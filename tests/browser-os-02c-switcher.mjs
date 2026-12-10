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
const beforeSize=await size(old,oldM),afterSize=await size(next,newM);assert.equal(oldM.manifest.filter(f=>retired(f.url)).length,0);assert.ok(newM.manifest.every(f=>!retired(f.url)));assert.ok(afterSize.bytes<=5560127*1.05);assert.ok(afterSize.bytes<=beforeSize.bytes*1.05);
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
 await page.getByLabel('Choisir une copie V15').setInputFiles(fixture);await page.getByLabel('Phrase secrète de la copie').fill('synthetic-production-release');await click('Vérifier la copie V15');await page.getByRole('checkbox').check();await click('Récupérer et ouvrir FACTEA');await heading('Mon espace de travail');await page.locator('.os-home[aria-busy=false]').waitFor();const before=await raw(page);assert.equal(JSON.parse(before).version,16);assert.equal(JSON.parse(before).rows.length,7);

 await shot('BEFORE-home');const baselineHeight=row.shots.at(-1).scrollHeight;
 assert.equal(await page.getByRole('button',{name:'Changer d’application',exact:true}).count(),0);
 await page.evaluate(()=>{window.__beforeController=navigator.serviceWorker.controller;});root=next;
 await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration('/');await r.update()});await page.waitForFunction(()=>navigator.serviceWorker.controller&&navigator.serviceWorker.controller!==window.__beforeController,{},{timeout:30000});
 const launcher=async()=>{await heading('Mon espace de travail');await page.locator('.os-home[aria-busy=false]').waitFor();};
 const open=id=>page.locator('[data-os-module="'+id+'"]').click();
 const home=async()=>{await page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Accueil',exact:true}).click();await launcher();};
 const checkDB=async()=>assert.equal(await raw(page),before);
 await page.reload();await launcher();await checkDB();assert.equal(await cacheCheck(page,newM),newM.manifest.length);await shot('AFTER-home');const afterHeight=row.shots.at(-1).scrollHeight;
 const geometry=await page.evaluate(()=>{const nav=document.querySelector('.bottom-nav'),rail=document.querySelector('.os-sidebar');const visible=e=>!!e&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().height>0;const navVisible=visible(nav),limit=navVisible?nav.getBoundingClientRect().top:innerHeight;return {navVisible,railVisible:visible(rail),visibleTiles:[...document.querySelectorAll('[data-os-module]')].filter(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=limit}).length};});
 const tileStyle=await page.locator('.os-tile').first().evaluate(e=>({minHeight:parseFloat(getComputedStyle(e).minHeight),columns:getComputedStyle(e).gridTemplateColumns,chevron:getComputedStyle(e.querySelector('.os-chevron')).display}));
 row.density={baselineHeight,afterHeight,...geometry,tileStyle};
 assert.equal(tileStyle.minHeight,view==='mobile'?80:94,'compact CSS must be applied');assert.equal(tileStyle.chevron,'none');
 assert.equal(geometry.navVisible,view==='mobile','bottom navigation visibility');assert.equal(geometry.railVisible,view==='desktop','desktop rail visibility');assert.ok(geometry.visibleTiles>=4,JSON.stringify(geometry));
 assert.ok(afterHeight<=baselineHeight+24,'preserve qualified compact height '+afterHeight+' vs '+baselineHeight);
 assert.match(await page.locator('[data-os-receivable]').innerText(),/360[,.]00\s*MAD/);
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
 await open('commercial');await heading('Tableau de bord');await page.locator('.r17-finance[aria-busy=false]').waitFor();await shot('commercial');await switcher.click();await dialog.locator('[data-os-switch="contacts"]').click();await page.locator('.view-memory').waitFor();assert.equal(await switcher.count(),0);await home();await open('commercial');await heading('Tableau de bord');await goImport();assert.equal(await switcher.count(),0);await picker.setInputFiles(resolve(repo,'fixtures/p0b/mixed-onepage.pdf'));await cta.waitFor();assert.ok(await cta.isEnabled());await click('Retour');await heading('Tableau de bord');await home();await checkDB();
 const openManager=async()=>{await page.locator('.os-quick').getByRole('button',{name:'Gérer mes modules'}).click();await heading('Mes modules');};
 await openManager();const sw=page.getByRole('switch',{name:'Assistant',exact:true});await sw.waitFor();
 if(await sw.getAttribute('aria-checked')==='false'){await sw.click();await page.waitForFunction(()=>document.querySelector('[role=switch][aria-label="Assistant"]')?.getAttribute('aria-checked')==='true');}
 page.once('dialog',d=>d.accept());await sw.click();await page.waitForFunction(()=>document.querySelector('[role=switch][aria-label="Assistant"]')?.getAttribute('aria-checked')==='false');await click('Retour');await launcher();assert.equal(await page.locator('[data-os-module="smart-calculator"]').count(),0);await switcher.click();assert.equal(await dialog.locator('[data-os-switch="assistant"], [data-os-switch="smart-calculator"]').count(),0);await dialog.getByRole('button',{name:'Fermer le sélecteur'}).click();
 await openManager();await sw.click();await page.waitForFunction(()=>document.querySelector('[role=switch][aria-label="Assistant"]')?.getAttribute('aria-checked')==='true');await click('Retour');await launcher();await open('smart-calculator');await heading('Choisir un modèle');await shot('direct-calculator');
 await page.reload();await launcher();const changed=JSON.parse(await raw(page)),original=JSON.parse(before);assert.deepEqual(changed.rows.filter(r=>r[0]!=='settings'),original.rows.filter(r=>r[0]!=='settings'));const withoutModules=r=>{const t=r.rows.find(r=>r[0]==='settings');return t[1].map((k,i)=>[k,t[2][i]]).filter(([k])=>k!=='r18-module-settings-v1')};assert.deepEqual(withoutModules(changed),withoutModules(original));
 unavailable=true;await page.reload();await launcher();await shot('offline-home');assert.equal(await page.locator('[data-os-module="smart-calculator"]').count(),1);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);row.status='PASS';row.switcher=true;row.preferences=true;row.moduleToggle=true;row.directCalculator=true;row.offline=true;row.db16=true;row.targets=targets.length;
 }catch(e){row.status='FAIL';row.error=String(e);await page.screenshot({path:resolve(base,view+'-failure.png')}).catch(()=>{});}finally{row.errors=errors;row.external=external;await ctx.close();await writeFile(resolve(base,'report.json'),JSON.stringify(report,null,2));}
}
}finally{if(browser)await browser.close();await new Promise(ok=>server.close(ok));}
console.log(JSON.stringify(report));if(report.views.some(r=>r.status!=='PASS'))process.exitCode=1;
