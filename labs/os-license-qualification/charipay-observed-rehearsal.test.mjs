import test from 'node:test';import assert from 'node:assert/strict';
import {correlateSandboxRefund} from './charipay-billing-evidence.mjs';
import {rehearseObservedRefund} from './charipay-observed-rehearsal.mjs';
import {LAB_LINK,LAB_REFUND_REFERENCE} from './charipay-refund-intent.mjs';
test('retrospective observation rehearsal: refund commit, restart, revoke, replay, expiry and export',()=>{
 const e=correlateSandboxRefund({operationId:42,externalReference:LAB_LINK,status:'SUCCESS',type:'PAYMENT',currency:'MAD',amount:149.9},{refundId:'fixture-only',refundReference:LAB_REFUND_REFERENCE,originalOperationId:42,refundAmount:149.9,currency:'MAD',status:'SUCCESS'});
 const result=rehearseObservedRefund(e);
 assert.deepEqual(result,{mode:'RETROSPECTIVE_LAB_ONLY',paid:true,refund:true,revoked:true,restartBeforeReconcile:true,replay:true,restartAfterReconcile:true,offlineExpiry:true,exportPreserved:true});
});
test('reject wrong scope or amount before creating rehearsal',()=>{
 assert.throws(()=>rehearseObservedRefund({mode:'LIVE',currency:'MAD',amountMinor:14990}),{message:'LAB_EVIDENCE_REQUIRED'});
 assert.throws(()=>rehearseObservedRefund({mode:'LAB_OBSERVATION_ONLY',currency:'MAD',amountMinor:1}),{message:'LAB_EVIDENCE_REQUIRED'});
});
