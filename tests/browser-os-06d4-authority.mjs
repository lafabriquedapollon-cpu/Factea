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
const report={engine,status:'FAIL',checks:[],phase:'setup',certificate:'ephemeral test certificate only; browser context exception; Node TLS validation separately tested'};
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',owner='33333333-3333-4333-8333-333333333333',actor='44444444-4444-4444-8444-444444444444',reader='55555555-5555-4555-8555-555555555555',at='2026-12-12T00:00:00.000Z';
const fields={name:'Fiche fictive A',company:'',address:'',ice:'',ifNumber:'',phone:'0600000000',email:'test@example.invalid'};
let now=Date.parse(at),authority,browser,server,handler,origin,cut=false;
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
 authority=new LabContactAuthority({fixtureDirectory:dir,create:true,clock:()=>now});authority.admitPolicyFromHarness(pa);authority.admitPolicyFromHarness(base(b));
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
 report.phase='browser-session';
 const csrf=await login(p,a,actor),otherCsrf=await login(other,b,actor),readCsrf=await login(ro,a,reader);
 const cookies=await ca.cookies(origin);assert.equal(cookies.length,1);assert.equal(cookies[0].name,'__Host-factea-lab');assert.equal(cookies[0].httpOnly,true);assert.equal(cookies[0].secure,true);assert.equal(cookies[0].sameSite,'Strict');assert.equal(cookies[0].path,'/');
 for(const pg of [p,p2,other,ro])assert.deepEqual(await pg.evaluate(()=>({cookie:document.cookie,local:localStorage.length,session:sessionStorage.length})),{cookie:'',local:0,session:0});
 mark('browser accepts Secure HttpOnly Strict cookie, no JS bearer or Web Storage');
 report.phase='tenant-permissions';
 const q=req(a,2,'contacts.create',{fields}),created=await send(p,'/command',q,csrf);assert.equal(created.status,200);assert.deepEqual(Object.keys(created.body).sort(),['id','requestId']);
 const qB=req(b,1,'contacts.create',{fields:{...fields,name:'Fiche fictive B'}});assert.equal((await send(other,'/command',qB,otherCsrf)).status,200);
 const beforeB=authority.inspectFromHarness(b);
 assert.deepEqual((await send(p2,'/command',q,csrf)).body,created.body);
 const read=await send(ro,'/command',list(a,2),readCsrf);assert.equal(read.status,200);assert.equal(read.body.items.length,1);assert.equal(read.body.items[0].name,fields.name);
 deny(await send(ro,'/command',req(a,2,'contacts.create',{fields:{...fields,name:'Refus'}}),readCsrf));
 deny(await send(p,'/command',list(b,1),csrf));deny(await send(other,'/command',list(a,2),otherCsrf));
 deny(await send(p,'/command',list(a,2),otherCsrf));deny(await send(p,'/command',list(a,2)));
 deny(await send(p,'/command',{...list(a,2),actorId:owner},csrf));
 for(const path of ['/restore','/admin','/checkpointFromHarness'])deny(await send(p,path,{},csrf));
 assert.equal(authority.inspectFromHarness(a).journal.length,1);assert.deepEqual(authority.inspectFromHarness(b),beforeB);
 mark('two tenants, reader denial, direct calls, CSRF and replay across tabs');
 report.phase='review-cas';
 const detail=await send(p,'/command',req(a,2,'contacts.get',{id:created.body.id}),csrf);assert.equal(detail.status,200);
 now+=1000;
 const edits=['0600111111','0600222222'].map(phone=>req(a,2,'contacts.update',{id:created.body.id,expected:detail.body.expected,fields:{...fields,phone}}));
 const editsResult=await Promise.all([send(p,'/command',edits[0],csrf),send(p2,'/command',edits[1],csrf)]);
 assert.deepEqual(editsResult.map(x=>x.status).sort(),[200,403]);assert.equal(authority.inspectFromHarness(a).journal.length,2);
 assert.deepEqual(authority.inspectFromHarness(b),beforeB);mark('two browser tabs race same review: exactly one durable write');
 report.phase='unavailable';
 const beforeA=authority.inspectFromHarness(a);cut=true;
 const blocked=await send(p,'/command',req(a,2,'contacts.create',{fields:{...fields,name:'Offline'}}),csrf);assert.equal(blocked.status,503);cut=false;
 assert.deepEqual(authority.inspectFromHarness(a),beforeA);mark('authority unavailable: no mutation or offline queue in test client');
 report.phase='logout-revocation';
 assert.equal((await send(p,'/logout',{},csrf)).status,200);deny(await send(p2,'/command',list(a,2),csrf));assert.equal((await ca.cookies(origin)).length,0);
 const fresh=await login(p,a,actor);
 authority.admitPolicyFromHarness(changeCompanyPolicy(pa,a,owner,2,{kind:'REVOKE',subject:actor},at,true));
 deny(await send(p,'/command',q,fresh));deny(await send(ro,'/command',list(a,2),readCsrf));
 assert.equal((await send(other,'/command',list(b,1),otherCsrf)).status,200);
 mark('logout across tabs and policy revocation refuse stale sessions, other tenant remains live');
 report.phase='restart';
 authority.close();authority=undefined;authority=new LabContactAuthority({fixtureDirectory:dir,clock:()=>now});handler=bind();
 deny(await send(other,'/command',list(b,1),otherCsrf));
 await cb.clearCookies();const freshB=await login(other,b,actor);
 assert.equal((await send(other,'/command',list(b,1),freshB)).status,200);
 assert.deepEqual(authority.inspectFromHarness(a),beforeA);assert.deepEqual(authority.inspectFromHarness(b),beforeB);
 assert.deepEqual(authority.inspectStorageFromHarness(),{synchronous:2,integrity:'ok',foreignKeys:0});
 mark('real SQLite restart invalidates old browser credentials and preserves both tenants');
 report.phase='complete';report.status='PASS';console.log('OS06D4_BROWSER PASS',engine,report.checks.length);
}finally{
 try{await browser?.close()}finally{try{if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}}finally{try{authority?.close()}finally{rmSync(dir,{recursive:true,force:true});rmSync(certDir,{recursive:true,force:true});writeFileSync(join(out,'os06d4-browser-'+engine+'.json'),JSON.stringify(report,null,2))}}}
}
