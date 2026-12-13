import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {verifyChariWebhook,sandboxKeyAllowed,CHARI_MAX_SKEW_MS,CHARI_SANDBOX_ORIGIN} from '../labs/os-license-qualification/charipay-webhook.mjs';
const now=1797177600000,secret='synthetic-current-key',nextSecret='synthetic-next-key';
const raw=Buffer.from('{"memo":"é","x": 1}\n');
const sign=(body,ts,key)=>createHmac('sha256',key).update(Buffer.concat([Buffer.from(ts+'.'),body])).digest('hex');
const input=(overrides={})=>({raw,timestamp:String(now),signature:sign(raw,String(now),secret),secret,now,...overrides});
test('E3a sandbox local gate excludes live and malformed keys',()=>{
 assert.equal(CHARI_SANDBOX_ORIGIN,'https://api-psp.charipay.ma');
 assert.equal(sandboxKeyAllowed('chari_sk_test_fixture'),true);
 for(const key of ['chari_sk_live_fixture','chari_sk_test_',' chari_sk_test_fixture','chari_sk_test_x\n',null,undefined])assert.equal(sandboxKeyAllowed(key),false);
});
test('E3a valid exact bytes give transport evidence only',()=>{
 assert.deepEqual(verifyChariWebhook(input()),{kind:'AUTHENTICATED_TRANSPORT_LAB_ONLY',bodySha256:createHash('sha256').update(raw).digest('hex'),timestampMs:now});
});
test('E3a byte tampering and JSON reserialization rejected',()=>{
 for(const changed of [Buffer.from('{"memo":"e","x": 1}\n'),Buffer.from(JSON.stringify(JSON.parse(raw)))])assert.equal(verifyChariWebhook(input({raw:changed})),null);
});
test('E3a malformed signatures and wrong secrets rejected',()=>{
 for(const signature of ['', '0'.repeat(64), 'g'.repeat(64),'a'.repeat(63),['a'.repeat(64)]])assert.equal(verifyChariWebhook(input({signature})),null);
 assert.equal(verifyChariWebhook(input({secret:'wrong'})),null);
});
test('E3a exact signed timestamp window both boundaries',()=>{
 for(const delta of [-CHARI_MAX_SKEW_MS,CHARI_MAX_SKEW_MS,-CHARI_MAX_SKEW_MS-1,CHARI_MAX_SKEW_MS+1]){
  const timestamp=String(now+delta),r=verifyChariWebhook(input({timestamp,signature:sign(raw,timestamp,secret)}));
  assert.equal(Boolean(r),Math.abs(delta)<=CHARI_MAX_SKEW_MS);
 }
});
test('E3a malformed time and invalid server clock fail closed',()=>{
 for(const timestamp of ['', 'NaN','Infinity','1e12','0'+now,String(now)+'.0',[String(now)],'9007199254740993'])assert.equal(verifyChariWebhook(input({timestamp})),null);
 for(const clock of [NaN,Infinity,-1,now+.5,String(now)])assert.equal(verifyChariWebhook(input({now:clock})),null);
});
test('E3a secret rotation only explicitly configured next secret',()=>{
 const nextSignature=sign(raw,String(now),nextSecret);
 assert.ok(verifyChariWebhook(input({signature:'invalid',nextSecret,nextSignature})));
 assert.equal(verifyChariWebhook(input({signature:'invalid',nextSignature})),null);
 assert.equal(verifyChariWebhook(input({signature:'invalid',nextSecret:'wrong',nextSignature})),null);
});
test('E3a invalid bodies, no parsing and no grant from untrusted headers',()=>{
 for(const body of ['',Buffer.alloc(0),Buffer.alloc(256*1024+1)])assert.equal(verifyChariWebhook(input({raw:body})),null);
 const body=Buffer.from('not JSON'),r=verifyChariWebhook(input({raw:body,signature:sign(body,String(now),secret),eventType:'payment.succeeded',eventId:'forged'}));
 assert.equal(r.kind,'AUTHENTICATED_TRANSPORT_LAB_ONLY');assert.equal('eventType' in r,false);assert.equal('paid' in r,false);
});

import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LabChariInbox,boundedWebhookBytes} from '../labs/os-license-qualification/charipay-webhook-inbox.mjs';
function inboxRequest(body,id='event-1',type='payment.succeeded',timestamp=String(now)){
 return {raw:body,rawHeaders:['X-CHARI-SIGNATURE',sign(body,timestamp,secret),'X-CHARI-TIMESTAMP',timestamp,'Chari-Event-Id',id,'Chari-Event-Type',type],secret,now};
}
test('E3f durable inbox deduplicates authenticated bytes across reopen and renamed unsigned id',()=>{
 const dir=mkdtempSync(join(tmpdir(),'factea-chari-'));const path=join(dir,'inbox.sqlite');
 let inbox;
 try{
  const body=Buffer.from('{"operationId":42}');
  inbox=new LabChariInbox(path);
  assert.deepEqual(inbox.admit(inboxRequest(body)),{status:200,kind:'OBSERVED_LAB_ONLY'});
  inbox.close();inbox=new LabChariInbox(path);
  assert.deepEqual(inbox.admit(inboxRequest(body)),{status:200,kind:'DUPLICATE_LAB_ONLY'});
  assert.deepEqual(inbox.admit(inboxRequest(body,'other-event')),{status:200,kind:'DUPLICATE_LAB_ONLY'});
  assert.equal(inbox.count(),1);
 }finally{inbox?.close();rmSync(dir,{recursive:true,force:true});}
});
test('E3f rejects tamper, duplicate headers, stale signatures and divergent replay',()=>{
 const inbox=new LabChariInbox(':memory:');
 try{
  const body=Buffer.from('{"operationId":42}'),req=inboxRequest(body);
  assert.equal(inbox.admit({...req,raw:Buffer.from('changed')}).status,401);
  assert.equal(inbox.admit({...req,rawHeaders:[...req.rawHeaders,'x-chari-signature',req.rawHeaders[1]]}).status,400);
  assert.equal(inbox.admit(inboxRequest(body,'event-1','payment.succeeded',String(now-300001))).status,401);
  assert.equal(inbox.count(),0);
  assert.equal(inbox.admit(req).status,200);
  assert.equal(inbox.admit(inboxRequest(Buffer.from('different'))).status,409);
  assert.equal(inbox.admit(inboxRequest(body,'other-event','refund.succeeded')).status,409);
  assert.equal(inbox.count(),1);
 }finally{inbox.close();}
});
test('E3f stream bounded before aggregation; no text normalization',async()=>{
 const a=Buffer.from('é'),b=Buffer.from(' x');
 assert.deepEqual(await boundedWebhookBytes([a,b]),Buffer.concat([a,b]));
 await assert.rejects(boundedWebhookBytes([Buffer.alloc(256*1024),Buffer.alloc(1)]),{message:'BODY_LIMIT'});
 await assert.rejects(boundedWebhookBytes(['not bytes']),{message:'INVALID_BODY'});
 await assert.rejects(boundedWebhookBytes([]),{message:'INVALID_BODY'});
});

import {createLabWebhookReceiver} from '../labs/os-license-qualification/charipay-webhook-http.mjs';
import {request as httpRequest} from 'node:http';
function httpHeaders(body,id='http-event',type='payment.succeeded'){
 const req=inboxRequest(body,id,type);
 return {'content-type':'application/json',...Object.fromEntries(Array.from({length:req.rawHeaders.length/2},(_,i)=>req.rawHeaders.slice(i*2,i*2+2)))};
}
test('E3g real loopback HTTP raw bytes persist before ACK and deduplicate',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'factea-chari-http-'));const path=join(dir,'inbox.sqlite');
 let inbox=new LabChariInbox(path),receiver;
 try{
  const body=Buffer.from('{"memo":"é", "amount":149.90}\n');
  receiver=createLabWebhookReceiver({inbox,secret,clock:()=>now});
  const url=await receiver.start();
  const send=()=>fetch(url,{method:'POST',headers:httpHeaders(body),body});
  const r=await send();assert.equal(r.status,200);assert.deepEqual(await r.json(),{accepted:true});assert.equal(inbox.count(),1);
  await receiver.close();receiver=null;inbox.close();inbox=new LabChariInbox(path);
  receiver=createLabWebhookReceiver({inbox,secret,clock:()=>now});const retryUrl=await receiver.start();
  const retry=await fetch(retryUrl,{method:'POST',headers:httpHeaders(body),body});assert.equal(retry.status,200);await retry.text();assert.equal(inbox.count(),1);
 }finally{await receiver?.close();inbox.close();rmSync(dir,{recursive:true,force:true});}
});
test('E3g HTTP refuses tampering, invalid routes, compressed and oversized bodies',async()=>{
 const inbox=new LabChariInbox(':memory:');const receiver=createLabWebhookReceiver({inbox,secret,clock:()=>now});
 try{
  const url=await receiver.start(),body=Buffer.from('{"amount":149.9}'),headers=httpHeaders(body);
  const check=async(target,options,status)=>{const r=await fetch(target,options);assert.equal(r.status,status);await r.text();};
  await check(url,{method:'GET'},405);
  await check(url+'?x=1',{method:'POST',headers,body},404);
  await check(url,{method:'POST',headers,body:Buffer.from('tampered')},401);
  await check(url,{method:'POST',headers:{...headers,'content-encoding':'gzip'},body},415);
  await check(url,{method:'POST',headers:{...headers,'content-type':'text/plain'},body},415);
  await check(url,{method:'POST',headers,body:Buffer.alloc(256*1024+1)},413);
  assert.equal(inbox.count(),0);
 }finally{await receiver.close();inbox.close();}
});
test('E3g HTTP refuses duplicate signature headers and does not ACK unavailable storage',async()=>{
 const body=Buffer.from('{"operationId":42}'),inbox=new LabChariInbox(':memory:');
 const receiver=createLabWebhookReceiver({inbox,secret,clock:()=>now});
 try{
  const url=await receiver.start();
  const headers=httpHeaders(body);
  const status=await new Promise((resolve,reject)=>{
   const req=httpRequest(url,{method:'POST',headers:{...headers,'X-CHARI-SIGNATURE':[headers['X-CHARI-SIGNATURE'],headers['X-CHARI-SIGNATURE']]}},r=>{r.resume();r.on('end',()=>resolve(r.statusCode));});
   req.on('error',reject);req.end(body);
  });
  assert.equal(status,400);assert.equal(inbox.count(),0);
 }finally{await receiver.close();inbox.close();}
 const broken=createLabWebhookReceiver({inbox:{admit(){return {status:503};}},secret,clock:()=>now});
 try{
  const url=await broken.start(),r=await fetch(url,{method:'POST',headers:httpHeaders(body),body});assert.equal(r.status,503);assert.deepEqual(await r.json(),{accepted:false});
 }finally{await broken.close();}
});

import {startLocalWebhookLab} from '../labs/os-license-qualification/charipay-webhook-runner.mjs';
test('E3h local runner rejects missing sandbox mode and API keys',async()=>{
 for(const config of [{},{mode:'SANDBOX_LAB_ONLY',secret:'chari_sk_test_fixture'},{mode:'SANDBOX_LAB_ONLY',secret:'chari_sk_live_fixture'},{mode:'SANDBOX_LAB_ONLY',secret:'short'},{mode:'LIVE',secret:'synthetic-webhook-secret'}])await assert.rejects(startLocalWebhookLab(config),{message:'INVALID_SANDBOX_WEBHOOK_CONFIG'});
});
test('E3h runner starts loopback only and accepts signed synthetic observation',async()=>{
 const key='synthetic-webhook-secret',lab=await startLocalWebhookLab({mode:'SANDBOX_LAB_ONLY',secret:key});
 try{
  assert.match(lab.url,/^http:\/\/127\.0\.0\.1:\d+\/lab\/charipay\/webhook$/);
  const body=Buffer.from('{"operationId":42}'),timestamp=String(Date.now());
  const r=await fetch(lab.url,{method:'POST',headers:{'content-type':'application/json','X-CHARI-SIGNATURE':sign(body,timestamp,key),'X-CHARI-TIMESTAMP':timestamp,'Chari-Event-Id':'runner-fixture','Chari-Event-Type':'payment.succeeded'},body});
  assert.equal(r.status,200);await r.text();assert.equal(lab.count(),1);
 }finally{await lab.close();rmSync(lab.dir,{recursive:true,force:true});}
});
