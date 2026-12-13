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
