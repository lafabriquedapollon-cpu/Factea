import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request} from 'node:https';
import {checkServerIdentity} from 'node:tls';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {LabContactAuthority} from '../labs/os-authority-qualification/authority.mjs';
import {createLabTransport} from '../labs/os-authority-qualification/transport.mjs';
import {initializeCompanyPolicy,changeCompanyPolicy} from '../src/domain/osCompanyPermissions.ts';
import {SESSION_IDLE_MS} from '../labs/os-authority-qualification/session.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',owner='33333333-3333-4333-8333-333333333333',actor='44444444-4444-4444-8444-444444444444',at='2026-12-12T00:00:00.000Z';
const fields={name:'Contact fictif',company:'',address:'Adresse fictive',ice:'',ifNumber:'',phone:'0600000000',email:'test@example.invalid'};
const req=(companyId=a,command='contacts.create',payload={fields})=>({companyId,revision:1,command,payload,requestId:randomUUID()});
const policy=(id,actions=['READ','WRITE'])=>changeCompanyPolicy(initializeCompanyPolicy(id,owner,at),id,owner,0,{kind:'SET_GRANTS',subject:actor,grants:[{module:'contacts',actions}]},at,true);
let dir,key,cert;
before(()=>{
 dir=mkdtempSync(join(tmpdir(),'factea-transport-cert-'));
 const result=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr||String(result.error));
 key=readFileSync(join(dir,'key.pem'));cert=readFileSync(join(dir,'cert.pem'));
});
after(()=>{if(dir)rmSync(dir,{recursive:true,force:true})});
async function setup(t,actions=['READ','WRITE']){
 let now=Date.parse(at),tick=0;
 const authority=new LabContactAuthority({clock:()=>now});authority.admitPolicyFromHarness(policy(a,actions));authority.admitPolicyFromHarness(policy(b));
 const proofs=new Map(),proof=(companyId=a,actorId=actor)=>{const id=randomBytes(32).toString('hex');proofs.set(id,{companyId,actorId});return id};
 let handle;
 const server=createServer({key,cert,minVersion:'TLSv1.2',requestTimeout:5000,headersTimeout:5000},(q,s)=>handle(q,s));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const port=server.address().port,origin='https://127.0.0.1:'+port;
 handle=createLabTransport({authority,origin,consumeVerifiedIdentity:id=>{const x=proofs.get(id);proofs.delete(id);return x},clock:()=>tick});
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));authority.close()});
 const send=(path,value,{headers={},method='POST',trusted=true,certificateHost='127.0.0.1',raw}={})=>new Promise((resolve,reject)=>{
  const data=raw??Buffer.from(JSON.stringify(value));
  const h={Origin:origin,'Content-Type':'application/json','Content-Length':data.length,...headers};
  for(const k of Object.keys(h))if(h[k]===null)delete h[k];
  const q=request({hostname:'127.0.0.1',port,path,method,headers:h,agent:false,ca:trusted?cert:undefined,checkServerIdentity:(_name,peer)=>checkServerIdentity(certificateHost,peer),timeout:5000},r=>{
   const chunks=[];r.on('data',c=>chunks.push(c));r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body:JSON.parse(Buffer.concat(chunks).toString())}));r.on('error',reject);
  });q.on('error',reject);q.on('timeout',()=>q.destroy(Error('timeout')));q.end(data);
 });
 const login=async(id=proof())=>{const r=await send('/session',{proof:id});assert.equal(r.status,200);return {cookie:r.headers['set-cookie'][0].split(';')[0],csrf:r.body.csrf,response:r}};
 const auth=s=>({Cookie:s.cookie,'X-Factea-CSRF':s.csrf});
 return {authority,send,login,proof,auth,advance:ms=>{now+=ms;tick+=ms}};
}
const denied=r=>{assert.equal(r.status,403);assert.deepEqual(r.body,{error:'REFUSED'});assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.headers['set-cookie'],undefined);assert.equal(r.headers['access-control-allow-origin'],undefined)};
test('real loopback TLS verified, secure host-only cookie, no bearer body, minimal result and replay',async t=>{
 const s=await setup(t),x=await s.login(),h=s.auth(x),q=req(),r=await s.send('/command',q,{headers:h});
 assert.equal(x.response.headers['set-cookie'][0],x.cookie+'; Path=/; Secure; HttpOnly; SameSite=Strict');
 assert.deepEqual(Object.keys(x.response.body),['csrf']);assert.equal(x.response.headers['cache-control'],'no-store');
 assert.equal(r.status,200);assert.deepEqual(Object.keys(r.body).sort(),['id','requestId']);assert.deepEqual((await s.send('/command',q,{headers:h})).body,r.body);
 assert.equal(s.authority.inspectFromHarness(a).journal.length,1);
 await assert.rejects(s.send('/command',q,{headers:h,trusted:false}));
 await assert.rejects(s.send('/command',q,{headers:h,certificateHost:'evil.invalid'}),{code:'ERR_TLS_CERT_ALTNAME_INVALID'});
});
test('identity is one-use server-bound, unknown proof and client actor injection rejected',async t=>{
 const s=await setup(t),proof=s.proof(),x=await s.login(proof);
 denied(await s.send('/session',{proof}));
 denied(await s.send('/session',{proof:s.proof(),actorId:owner}));
 denied(await s.send('/session',{proof:'a'.repeat(64)}));
 denied(await s.send('/command',{...req(),actorId:owner},{headers:s.auth(x)}));
 denied(await s.send('/command',req(b),{headers:s.auth(x)}));
 assert.equal(s.authority.inspectFromHarness(a).journal.length,0);assert.equal(s.authority.inspectFromHarness(b).journal.length,0);
});
test('exact origin/host/method/route; no alternate bearer, CORS, query or harness access',async t=>{
 const s=await setup(t),x=await s.login(),h=s.auth(x),q=req();
 for(const headers of [{Origin:null},{Origin:'null'},{Origin:'https://evil.invalid'},{Host:'evil.invalid'},{Authorization:'Bearer '+x.cookie}])denied(await s.send('/command',q,{headers:{...h,...headers}}));
 for(const path of ['/command?x=1','/admitPolicyFromHarness','/checkpointFromHarness','/restore','/admin','/'])denied(await s.send(path,q,{headers:h}));
 denied(await s.send('/command',q,{method:'GET',headers:h}));
 assert.equal(s.authority.inspectFromHarness(a).journal.length,0);
});
test('CSRF is bound to session, missing and ambiguous credentials denied',async t=>{
 const s=await setup(t),x=await s.login(),y=await s.login(),q=req(),h=s.auth(x);
 for(const headers of [{Cookie:null},{Cookie:x.cookie+'; '+x.cookie},{'X-Factea-CSRF':null},{'X-Factea-CSRF':y.csrf},{'X-Factea-CSRF':'0'.repeat(64)}])denied(await s.send('/command',q,{headers:{...h,...headers}}));
 denied(await s.send('/logout',{}, {headers:{...h,'X-Factea-CSRF':null}}));
 assert.equal((await s.send('/command',q,{headers:h})).status,200);
});
test('strict body bounds/media/UTF8, malformed JSON and extra logout fields do not mutate',async t=>{
 const s=await setup(t),x=await s.login(),h=s.auth(x),q=req();
 for(const raw of [Buffer.alloc(4097,65),Buffer.from('{'),Buffer.from([0xc3,0x28])])denied(await s.send('/command',q,{headers:h,raw}));
 denied(await s.send('/command',q,{headers:{...h,'Content-Type':'text/plain'}}));
 denied(await s.send('/command',q,{headers:{...h,'Content-Encoding':'gzip'}}));
 denied(await s.send('/logout',{extra:true},{headers:h}));
 assert.equal(s.authority.inspectFromHarness(a).journal.length,0);
 assert.equal((await s.send('/command',q,{headers:h})).status,200);
});
test('logout invalidates bearer, expiration and revocation deny even same receipt; other tenant unaffected',async t=>{
 const s=await setup(t),x=await s.login(),y=await s.login(),z=await s.login(s.proof(b)),q=req();
 assert.equal((await s.send('/command',q,{headers:s.auth(x)})).status,200);
 const r=await s.send('/logout',{}, {headers:s.auth(x)});assert.equal(r.status,200);assert.match(r.headers['set-cookie'][0],/Max-Age=0/);
 denied(await s.send('/command',q,{headers:s.auth(x)}));
 s.advance(SESSION_IDLE_MS);denied(await s.send('/command',q,{headers:s.auth(y)}));denied(await s.send('/command',req(b),{headers:s.auth(z)}));
 const fresh=await s.login(),other=await s.login(s.proof(b));
 s.authority.admitPolicyFromHarness(changeCompanyPolicy(policy(a),a,owner,1,{kind:'REVOKE',subject:actor},at,true));
 denied(await s.send('/command',q,{headers:s.auth(fresh)}));
 denied(await s.send('/session',{proof:s.proof()}));
 assert.equal((await s.send('/command',req(b),{headers:s.auth(other)})).status,200);
 assert.equal(s.authority.inspectFromHarness(a).journal.length,1);
});
test('READ-only actor cannot mutate even with valid identity and CSRF',async t=>{
 const s=await setup(t,['READ']),x=await s.login(),h=s.auth(x);
 denied(await s.send('/command',req(),{headers:h}));
 const r=await s.send('/command',req(a,'contacts.list',{offset:0,limit:10}),{headers:h});
 assert.equal(r.status,200);assert.deepEqual(r.body,{items:[],nextOffset:null});assert.equal(s.authority.inspectFromHarness(a).journal.length,0);
});
test('bounded global laboratory login attempts and window reset',async t=>{
 const s=await setup(t);
 for(let i=0;i<8;i++)denied(await s.send('/session',{proof:randomBytes(32).toString('hex')}));
 const id=s.proof(),r=await s.send('/session',{proof:id});assert.equal(r.status,429);assert.equal(r.headers['retry-after'],'60');
 s.advance(60000);await s.login(id);
});
