import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryIdFromTest,deliveryDiagnostic,inboundDiagnostic} from './charipay-delivery-diagnostic.mjs';
test('extract one safe delivery identifier, reject ambiguous or path injection',()=>{
 assert.equal(deliveryIdFromTest({deliveryId:'test-123'}),'test-123');
 assert.equal(deliveryIdFromTest({data:{deliveryId:'test-123'}}),'test-123');
 assert.equal(deliveryIdFromTest({id:'x',deliveryId:'y'}),null);
 assert.equal(deliveryIdFromTest({deliveryId:'../secret'}),null);
 assert.equal(deliveryIdFromTest({}),null);
});
test('diagnostic allowlist does not reveal arbitrary status, payload, identifiers or error text',()=>{
 const d=deliveryDiagnostic({id:'sensitive-id',status:'pending',attemptCount:2,lastHttpStatus:401,payload:'secret-payload',lastError:'sensitive-error',data:{status:'sensitive-status'}});
 assert.equal(d.root.status,'PENDING');assert.equal(d.root.attemptCount,2);assert.equal(d.root.lastHttpStatus,401);assert.equal(d.root.payloadPresent,true);assert.equal(d.data.status,'OTHER');
 assert.doesNotMatch(JSON.stringify(d),/sensitive|secret-payload/);
});
test('inbound projection includes only presence booleans and response status',()=>{
 assert.deepEqual(inboundDiagnostic(['X-CHARI-SIGNATURE','secret','Chari-Webhook-Id','private-id'],401),{status:401,signature:true,timestamp:false,eventId:false,eventType:false,deliveryId:true});
});
