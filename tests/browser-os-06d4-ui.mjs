import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {mkdtempSync,readFileSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {LabContactAuthority} from '../labs/os-authority-qualification/authority.mjs';
import {createLabTransport} from '../labs/os-authority-qualification/transport.mjs';
import {initializeCompanyPolicy,changeCompanyPolicy} from '../src/domain/osCompanyPermissions.ts';

const engine=process.argv[2];assert.ok(['chromium','webkit'].includes(engine));
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright');
const out=resolve(process.env.OS_EVIDENCE);mkdirSync(out,{recursive:true});
const report={engine,status:'FAIL',checks:[],visual:[],phase:'setup',certificate:'ephemeral test certificate only; browser context exception; Node TLS validation separately tested'};
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',owner='33333333-3333-4333-8333-333333333333',actor='44444444-4444-4444-8444-444444444444',reader='55555555-5555-4555-8555-555555555555',at='2026-12-12T00:00:00.000Z';
const fields={name:'Fiche fictive A',company:'',address:'',ice:'',ifNumber:'',phone:'0600000000',email:'test@example.invalid'};
let now=Date.parse(at),authority,browser,server,handler,origin,cut=false;
const dir=mkdtempSync(join(tmpdir(),'factea-authority-qual-')),certDir=mkdtempSync(join(tmpdir(),'factea-browser-cert-'));
const uiHtml=readFileSync(new URL('../labs/os-authority-qualification/ui.html',import.meta.url),'utf8'),uiJs=readFileSync(new URL('../labs/os-authority-qualification/ui.js',import.meta.url),'utf8');
const proofs=new Map();
const proof=(companyId,actorId)=>{const p=randomBytes(32).toString('hex');proofs.set(p,{companyId,actorId});return p};
const consume=p=>{const i=proofs.get(p);proofs.delete(p);return i};
const base=id=>changeCompanyPolicy(initializeCompanyPolicy(id,owner,at),id,owner,0,{kind:'SET_GRANTS',subject:actor,grants:[{module:'contacts',actions:['READ','WRITE']}]},at,true);
const pa=changeCompanyPolicy(base(a),a,owner,1,{kind:'SET_GRANTS',subject:reader,grants:[{module:'contacts',actions:['READ']}]},at,true);
const req=(companyId,revision,command,payload)=>({companyId,revision,command,payload,requestId:randomUUID()});
const list=(id,rev)=>req(id,rev,'contacts.list',{offset:0,limit:10});
const deny=r=>{assert.equal(r.status,403);assert.deepEqual(r.body,{error:'REFUSED'});assert.equal(r.cache,'no-store')};
const mark=s=>report.checks.push(s);
try{
 const openssl=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',join(certDir,'key.pem'),'-out',join(certDir,'cert.pem')],{encoding:'utf8'});
 assert.equal(openssl.status,0,openssl.stderr||String(openssl.error));
 authority=new LabContactAuthority({fixtureDirectory:dir,create:true,clock:()=>now});authority.admitPolicyFromHarness(pa);authority.admitPolicyFromHarness(base(b));
 server=createServer({key:readFileSync(join(certDir,'key.pem')),cert:readFileSync(join(certDir,'cert.pem')),minVersion:'TLSv1.2',requestTimeout:5000,headersTimeout:5000},(q,s)=>{
  if(cut){s.writeHead(503,{'Cache-Control':'no-store'});s.end();return}
  // Test document only, no product UI, credential injection or application routes.
  if(q.method==='GET'&&q.url==='/fixture'){s.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; connect-src 'self'; frame-ancestors 'none'"});s.end('<!doctype html><html lang="fr"><meta charset="utf-8"><title>FACTEA — Banc isolé</title><p>Banc synthétique</p></html>');return}
  if(q.method==='GET'&&/^\/ui\/(writer|reader|other|owner)$/.test(q.url)){s.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'"});s.end(uiHtml.replace('__PROFILE__',q.url.split('/').at(-1)));return}
  if(q.method==='GET'&&q.url==='/ui.js'){s.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});s.end(uiJs);return}
  handler(q,s);
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');origin='https://127.0.0.1:'+server.address().port;
 const bind=()=>createLabTransport({authority,origin,consumeVerifiedIdentity:consume});handler=bind();
 browser=await pw[engine].launch();
 const context=async()=>{const c=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block'});await c.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());return c};
 const ca=await context(),cb=await context(),cr=await context(),co=await context();
 const page=async(c,path)=>{const p=await c.newPage();p.setDefaultTimeout(15000);await p.goto(origin+path);return p};
 const shot=async(p,label)=>{for(const [width,height] of [[390,844],[1440,900]]){await p.setViewportSize({width,height});const d=await p.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));assert.equal(d.scroll,d.viewport,label+' overflow');const name='d4b-'+label+'-'+width+'.png';await p.screenshot({path:join(out,name),fullPage:true,animations:'disabled'});report.visual.push({name,...d})}};
 const status=async(p,message)=>{await p.getByRole('status').getByText(message,{exact:true}).waitFor()};
 const open=async(p,id,actorId)=>{await p.getByLabel('Preuve de test').fill(proof(id,actorId));await p.getByRole('button',{name:'Ouvrir la session'}).click();await status(p,'Session connectée.');assert.equal(await p.locator('#proof').inputValue(),'')};
 const name=async(p,value,phone='0600000000')=>{await p.getByLabel('Nom',{exact:true}).fill(value);await p.getByLabel('Téléphone',{exact:true}).fill(phone)};
 const save=async p=>{await p.getByRole('button',{name:'Enregistrer',exact:true}).click();await status(p,'Contact enregistré.')};
 const p=await page(ca,'/fixture');await shot(p,'before');await p.goto(origin+'/ui/writer');
 const other=await page(cb,'/ui/other'),ro=await page(cr,'/ui/reader'),op=await page(co,'/ui/owner');
 for(const pg of [p,other,ro,op])pg.on('pageerror',e=>report.checks.push('PAGE_ERROR '+String(e)));
 report.phase='ui-login';await shot(p,'after-signin');await open(p,a,actor);await open(other,b,actor);await open(ro,a,reader);await open(op,a,owner);
 assert.equal(await p.locator('#tenant').textContent(),'Société fictive A');assert.equal(await other.locator('#tenant').textContent(),'Société fictive B');
 assert.equal(await ro.getByRole('button',{name:'Enregistrer',exact:true}).count(),0);
 assert.equal(await op.getByRole('button',{name:'Enregistrer',exact:true}).count(),1);
 await name(p,'Fiche fictive A');await save(p);await name(other,'Fiche fictive B');await save(other);
 await ro.getByRole('button',{name:'Actualiser'}).click();await status(ro,'Répertoire actualisé.');
 await op.getByRole('button',{name:'Actualiser'}).click();await status(op,'Répertoire actualisé.');
 assert.equal(await ro.getByText('Fiche fictive A',{exact:true}).count(),1);assert.equal(await ro.getByText('Fiche fictive B',{exact:true}).count(),0);assert.equal(await other.getByText('Fiche fictive A',{exact:true}).count(),0);
 assert.equal(await ro.getByRole('button',{name:/Modifier/}).count(),0);mark('writer and owner contact UI, reader only, tenant labels and lists');
 report.phase='ui-edit';const beforeB=authority.inspectFromHarness(b);
 await p.getByRole('button',{name:'Modifier Fiche fictive A'}).click();await status(p,'Fiche à jour.');now+=1000;
 await name(p,'Fiche fictive A modifiée','0600111111');await save(p);
 assert.equal(await p.getByText('Fiche fictive A modifiée',{exact:true}).count(),1);assert.equal(authority.inspectFromHarness(a).journal.length,2);assert.deepEqual(authority.inspectFromHarness(b),beforeB);
 await ro.getByRole('button',{name:'Actualiser'}).click();await status(ro,'Répertoire actualisé.');
 await shot(p,'after-writer');await shot(ro,'after-reader');await shot(op,'after-owner');mark('reviewed edit persists exactly once; screenshots same viewports');
 report.phase='ui-direct';const forged=await ro.evaluate(async({q})=>{const r=await fetch('/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q)});return r.status},{q:req(a,2,'contacts.create',{fields})});assert.equal(forged,403);
 // A valid session cannot call an unimplemented admin route (D4a also tests reader with valid CSRF).
 const admin=await op.evaluate(async()=>{const r=await fetch('/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});return r.status});assert.equal(admin,403);mark('direct forged mutation and admin route denied');
 report.phase='ui-offline';const beforeA=authority.inspectFromHarness(a);cut=true;await name(p,'Ne doit pas être créé');await p.getByRole('button',{name:'Enregistrer',exact:true}).click();await status(p,'Autorité indisponible. Aucune action ne sera rejouée automatiquement.');cut=false;
 assert.equal(await p.getByText('Fiche fictive A modifiée',{exact:true}).count(),0);assert.deepEqual(authority.inspectFromHarness(a),beforeA);await shot(p,'after-offline');
 await p.getByRole('button',{name:'Se déconnecter'}).click();await status(p,'Session fermée.');await open(p,a,actor);
 report.phase='ui-revocation';authority.admitPolicyFromHarness(changeCompanyPolicy(pa,a,owner,2,{kind:'REVOKE',subject:actor},at,true));
 await p.getByRole('button',{name:'Actualiser'}).click();await status(p,'Accès refusé. Reconnexion nécessaire.');
 assert.equal(await p.getByText('Fiche fictive A modifiée',{exact:true}).count(),0);assert.equal(await p.getByRole('button',{name:'Enregistrer',exact:true}).count(),0);await shot(p,'after-revoked');
 await other.getByRole('button',{name:'Actualiser'}).click();await status(other,'Répertoire actualisé.');assert.equal(await other.getByText('Fiche fictive B',{exact:true}).count(),1);
 assert.deepEqual(authority.inspectFromHarness(a),beforeA);assert.deepEqual(authority.inspectFromHarness(b),beforeB);
 for(const pg of [p,other,ro,op])assert.deepEqual(await pg.evaluate(()=>({cookie:document.cookie,local:localStorage.length,session:sessionStorage.length})),{cookie:'',local:0,session:0});
 assert.equal(report.checks.filter(x=>x.startsWith('PAGE_ERROR')).length,0);mark('offline and revoked UI clears visible data; other tenant remains available; no Web Storage');
 report.phase='complete';report.status='PASS';console.log('OS06D4_UI PASS',engine,report.checks.length,report.visual.length);
}finally{
 try{await browser?.close()}finally{try{if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}}finally{try{authority?.close()}finally{rmSync(dir,{recursive:true,force:true});rmSync(certDir,{recursive:true,force:true});writeFileSync(join(out,'os06d4-ui-'+engine+'.json'),JSON.stringify(report,null,2))}}}
}
