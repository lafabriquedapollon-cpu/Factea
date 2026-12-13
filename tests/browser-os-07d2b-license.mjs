import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {mkdtempSync,readFileSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes,randomUUID,generateKeyPairSync} from 'node:crypto';
import {issueLabLicense,labLicenseKeyId} from '../labs/os-license-qualification/license.mjs';
import {LabLicenseAuthority,LAB_LEASE_MS,verifyLabLease} from '../labs/os-license-qualification/lease.mjs';
import {createLabContactUsageGate} from '../labs/os-license-qualification/contact-pilot.mjs';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {LabContactAuthority} from '../labs/os-authority-qualification/authority.mjs';
import {createLabTransport} from '../labs/os-authority-qualification/transport.mjs';
import {initializeCompanyPolicy,changeCompanyPolicy} from '../src/domain/osCompanyPermissions.ts';

const engine=process.argv[2];assert.ok(['chromium','webkit'].includes(engine));
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright');
const out=resolve(process.env.OS_EVIDENCE);mkdirSync(out,{recursive:true});
const report={engine,status:'FAIL',checks:[],phase:'setup',certificate:'ephemeral test certificate only; browser context exception; Node TLS validation separately tested'};
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',owner='33333333-3333-4333-8333-333333333333',actor='44444444-4444-4444-8444-444444444444',reader='55555555-5555-4555-8555-555555555555',at='2026-12-12T00:00:00.000Z';
const fields={name:'Fiche fictive A',company:'',address:'',ice:'',ifNumber:'',phone:'0600000000',email:'test@example.invalid'};
let now=Date.parse(at),authority,browser,server,handler,origin,cut=false,licenseAuthority,cp,receipt;
const start=now,installationId='77777777-7777-4777-8777-777777777777',licenseId='88888888-8888-4888-8888-888888888888';
const licenseDir=mkdtempSync(join(tmpdir(),'factea-license-authority-'));
const dir=mkdtempSync(join(tmpdir(),'factea-authority-qual-')),certDir=mkdtempSync(join(tmpdir(),'factea-browser-cert-'));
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
 const issuer=generateKeyPairSync('ed25519'),leaseKey=generateKeyPairSync('ed25519'),ring=new Map([[labLicenseKeyId(issuer.publicKey),issuer.publicKey]]);
 const wire=issueLabLicense(issuer.privateKey,issuer.publicKey,{version:1,licenseId,installationId,revision:1,kind:'TRIAL',issuedAt:start,startsAt:start,expiresAt:start+30*LAB_LEASE_MS,modules:['contacts']});
 licenseAuthority=new LabLicenseAuthority({directory:licenseDir,subjectId:owner,installationId,leasePrivateKey:leaseKey.privateKey,leasePublicKey:leaseKey.publicKey,clock:()=>now,create:true});
 cp=licenseAuthority.admitFromHarness(licenseAuthority.checkpointFromHarness(),wire,ring);
 const refresh=()=>{const r=licenseAuthority.leaseFromHarness(cp,ring);cp=r.checkpoint;const v=verifyLabLease(r.wire,{publicKey:leaseKey.publicKey,subjectId:owner,installationId,licenseDigest:cp.digest});receipt={licenseWire:wire,approvedKeyRing:ring,leaseWire:r.wire,leasePublicKey:leaseKey.publicKey,approvedReceipt:{counter:v.claims.counter,digest:v.digest},highWater:now,elapsedSinceReceipt:0};};
 refresh();
 const approvedCatalogue=Object.fromEntries(OS_MODULE_IDS.map(m=>[m,m==='contacts'?'PREMIUM':'FREE']));
 const usageGateFromHarness=createLabContactUsageGate({companyId:a,subjectId:owner,installationId,approvedCatalogue,readApprovedLeaseFromHarness:()=>receipt});
 authority=new LabContactAuthority({fixtureDirectory:dir,create:true,clock:()=>now,usageGateFromHarness});authority.admitPolicyFromHarness(pa);authority.admitPolicyFromHarness(base(b));
 server=createServer({key:readFileSync(join(certDir,'key.pem')),cert:readFileSync(join(certDir,'cert.pem')),minVersion:'TLSv1.2',requestTimeout:5000,headersTimeout:5000},(q,s)=>{
  if(cut){s.writeHead(503,{'Cache-Control':'no-store'});s.end();return}
  // Test document only, no product UI, credential injection or application routes.
  if(q.method==='GET'&&q.url==='/fixture'){s.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; connect-src 'self'; frame-ancestors 'none'"});s.end('<!doctype html><html lang="fr"><meta charset="utf-8"><title>FACTEA — Banc isolé</title><p>Banc synthétique</p></html>');return}
  handler(q,s);
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');origin='https://127.0.0.1:'+server.address().port;
 const bind=()=>createLabTransport({authority,origin,consumeVerifiedIdentity:consume});handler=bind();
 browser=await pw[engine].launch();
 const context=async()=>{const c=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block'});await c.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());return c};
 const ca=await context(),cb=await context(),cr=await context();
 const page=async c=>{const p=await c.newPage();p.setDefaultTimeout(15000);await p.goto(origin+'/fixture');return p};
 const p=await page(ca),p2=await page(ca),other=await page(cb),ro=await page(cr);
 const send=(p,path,value,csrf)=>p.evaluate(async({path,value,csrf})=>{
  const headers={'Content-Type':'application/json'};if(csrf!==undefined)headers['X-Factea-CSRF']=csrf;
  const r=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',headers,body:JSON.stringify(value)});
  return {status:r.status,body:r.status===503?null:await r.json(),cache:r.headers.get('cache-control'),cookieHeader:r.headers.get('set-cookie')};
 },{path,value,csrf});
 const login=async(p,id,actorId)=>{const r=await send(p,'/session',{proof:proof(id,actorId)});assert.equal(r.status,200);assert.deepEqual(Object.keys(r.body),['csrf']);assert.equal(r.cookieHeader,null);assert.equal(r.cache,'no-store');return r.body.csrf};
 report.phase='active';
 let csrf=await login(p,a,actor);const otherCsrf=await login(other,b,actor),readCsrf=await login(ro,a,reader);
 const q=req(a,2,'contacts.create',{fields}),created=await send(p,'/command',q,csrf);assert.equal(created.status,200);
 const id=created.body.id,before=authority.inspectFromHarness(a);
 assert.equal(before.contacts.length,1);assert.equal(before.journal.length,1);
 assert.deepEqual((await send(p2,'/command',q,csrf)).body,created.body);
 deny(await send(ro,'/command',req(a,2,'contacts.create',{fields:{...fields,name:'Lecture seule'}}),readCsrf));
 deny(await send(other,'/command',req(b,1,'contacts.create',{fields}),otherCsrf));
 deny(await send(p,'/command',{...q,verifiedClaims:{},safetyAllowed:true},csrf));
 assert.deepEqual(authority.inspectFromHarness(a),before);assert.equal(authority.inspectFromHarness(b).contacts.length,0);
 mark('signed gate and tenant/role checks on real HTTPS dispatch; exact replay before expiry');
 report.phase='expiry';
 now=start+LAB_LEASE_MS;await ca.clearCookies();csrf=await login(p,a,actor);
 const detail=await send(p,'/command',req(a,2,'contacts.get',{id}),csrf);assert.equal(detail.status,200);assert.equal(detail.body.fields.name,fields.name);
 deny(await send(p,'/command',req(a,2,'contacts.create',{fields:{...fields,name:'Expiré'}}),csrf));
 deny(await send(p2,'/command',req(a,2,'contacts.update',{id,expected:detail.body.expected,fields:{...fields,name:'Expiré'}}),csrf));
 deny(await send(p,'/command',q,csrf));assert.deepEqual(authority.inspectFromHarness(a),before);
 mark('fresh session after lease expiry: read allowed, write/replay refused without mutation');
 report.phase='refresh';
 refresh();now+=1000;
 const r=await send(p2,'/command',req(a,2,'contacts.update',{id,expected:detail.body.expected,fields:{...fields,name:'Renouvelé'}}),csrf);assert.equal(r.status,200);
 const after=authority.inspectFromHarness(a);assert.equal(after.contacts[0].name,'Renouvelé');assert.equal(after.journal.length,2);
 mark('new signed receipt restores write, same company permissions');
 report.phase='revocation';
 now+=1000;cp=licenseAuthority.revokeFromHarness(cp);refresh();
 deny(await send(p,'/command',req(a,2,'contacts.create',{fields:{...fields,name:'Révoqué'}}),csrf));
 const view=await send(p2,'/command',req(a,2,'contacts.get',{id}),csrf);assert.equal(view.status,200);assert.equal(view.body.fields.name,'Renouvelé');
 for(const route of ['/license','/activate','/checkpointFromHarness'])deny(await send(p,route,{},csrf));
 assert.deepEqual(authority.inspectFromHarness(a),after);mark('revoked receipt blocks writes; no raw activation RPC; existing reads preserved');
 report.phase='restart';
 authority.close();authority=undefined;authority=new LabContactAuthority({fixtureDirectory:dir,clock:()=>now,usageGateFromHarness});handler=bind();
 deny(await send(p,'/command',list(a,2),csrf));await ca.clearCookies();csrf=await login(p,a,actor);
 assert.equal((await send(p,'/command',list(a,2),csrf)).status,200);
 deny(await send(p,'/command',req(a,2,'contacts.create',{fields:{...fields,name:'Après reprise'}}),csrf));
 assert.deepEqual(authority.inspectFromHarness(a),after);assert.deepEqual(authority.inspectStorageFromHarness(),{synchronous:2,integrity:'ok',foreignKeys:0});
 mark('SQLite restart, new session, same revocation and preserved data');
 report.phase='complete';report.status='PASS';console.log('OS07D2B_BROWSER PASS',engine,report.checks.length);
}catch(e){report.error=String(e);throw e}finally{
 try{await browser?.close()}finally{try{if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}}finally{try{authority?.close();licenseAuthority?.close()}finally{rmSync(dir,{recursive:true,force:true});rmSync(certDir,{recursive:true,force:true});rmSync(licenseDir,{recursive:true,force:true});writeFileSync(join(out,'os07d2b-browser-'+engine+'.json'),JSON.stringify(report,null,2))}}}
}
