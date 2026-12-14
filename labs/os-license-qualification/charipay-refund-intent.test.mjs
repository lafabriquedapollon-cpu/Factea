import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLabRefundIntent,LAB_LINK,LAB_AMOUNT,LAB_REFUND_REFERENCE} from './charipay-refund-intent.mjs';
const detail={operationId:42,externalReference:LAB_LINK,status:'SUCCESS',type:'PAYMENT',currency:'MAD',amount:LAB_AMOUNT};
test('fixed full synthetic refund intent is deterministic and bounded',()=>{
 const a=buildLabRefundIntent(detail,42),b=buildLabRefundIntent({...detail},42);
 assert.deepEqual(a,b);assert.equal(a.refundReference,LAB_REFUND_REFERENCE);assert.ok(a.refundReference.length<=64);assert.equal(a.refundAmount,149.9);assert.equal(a.operationId,42);assert.ok(Object.isFrozen(a));
});
test('refund intent rejects wrong link, amount, status, type, currency and operation',()=>{
 for(const patch of [{externalReference:'different'},{externalReference:null},{amount:150},{amount:'149.9'},{status:'PENDING'},{type:'REFUND'},{currency:'USD'},{operationId:43}])assert.throws(()=>buildLabRefundIntent({...detail,...patch},42),{message:'ORIGINAL_PAYMENT_NOT_PROVEN'});
});
