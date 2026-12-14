import test from 'node:test';
import assert from 'node:assert/strict';
import {refundFacts,exactRefundIdentity} from './charipay-refund-result.mjs';
const intent={operationId:42,refundReference:'fixed-lab',refundAmount:149.9};
const response={refundId:'r-1',refundReference:'fixed-lab',originalOperationId:42,amount:149.9,currency:'MAD',status:'SUCCESS'};
test('exact original, reference, amount, currency and stable refund ID required',()=>{
 assert.equal(exactRefundIdentity(response,intent),'r-1');
 for(const patch of [{refundId:'../x'},{refundReference:'wrong'},{originalOperationId:43},{amount:150},{refundAmount:150},{currency:'USD'},{currency:undefined},{status:'FAILED'},{paymentOperationId:43}])assert.equal(exactRefundIdentity({...response,...patch},intent),null);
});
test('diagnostics do not leak IDs, raw fields or free text',()=>{
 const f=refundFacts({...response,status:'private-status',privateData:'secret-value'},intent);
 assert.equal(f.status,'OTHER');assert.deepEqual(f.originalMatches,['originalOperationId']);assert.doesNotMatch(JSON.stringify(f),/private|secret|fixed-lab|r-1/);
});
