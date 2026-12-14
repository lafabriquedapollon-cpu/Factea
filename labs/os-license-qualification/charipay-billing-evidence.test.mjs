import test from 'node:test';
import assert from 'node:assert/strict';
import {uuid} from './wire.mjs';
import {correlateSandboxRefund} from './charipay-billing-evidence.mjs';
import {LAB_ORDER,LAB_LINK,LAB_REFUND_REFERENCE} from './charipay-refund-intent.mjs';
const payment={operationId:42,externalReference:LAB_LINK,status:'SUCCESS',type:'PAYMENT',currency:'MAD',amount:149.9};
const refund={refundId:'r-1',refundReference:LAB_REFUND_REFERENCE,originalOperationId:42,operationId:42,refundAmount:149.9,currency:'MAD',status:'SUCCESS'};
test('provider observations correlate stable synthetic identifiers without exposing provider IDs',()=>{
 const e=correlateSandboxRefund(payment,refund);
 assert.deepEqual(e,correlateSandboxRefund({...payment},{...refund}));
 assert.equal(e.orderId,LAB_ORDER);assert.equal(e.amountMinor,14990);assert.equal(e.mode,'LAB_OBSERVATION_ONLY');
 assert.ok([e.transactionId,e.paymentEventId,e.refundEventId].every(uuid));
 assert.notEqual(e.paymentEventId,e.refundEventId);assert.notEqual(e.transactionId,e.paymentEventId);
 assert.equal(Object.isFrozen(e),true);assert.equal('operationId' in e,false);assert.equal('refundId' in e,false);
});
test('correlation rejects pending, partial, wrong original, alias-only or conflicting refund',()=>{
 for(const patch of [{status:'PENDING'},{refundAmount:149.8},{originalOperationId:43},{originalOperationId:undefined},{refundReference:'other'},{currency:'USD'},{refundId:'../unsafe'},{amount:150},{paymentOperationId:43}])assert.throws(()=>correlateSandboxRefund(payment,{...refund,...patch}),{message:'REFUND_EVIDENCE_NOT_PROVEN'});
 assert.throws(()=>correlateSandboxRefund({...payment,externalReference:'wrong'},refund),{message:'ORIGINAL_PAYMENT_NOT_PROVEN'});
});
