// E3l LAB ONLY. Provider response validation, not an authorization or signing API.
// Callers must fetch observations from authenticated server APIs. Untrusted JSON is not proof.
import {createHash} from 'node:crypto';
import {buildLabRefundIntent,LAB_ORDER,LAB_LINK,LAB_AMOUNT,LAB_REFUND_REFERENCE} from './charipay-refund-intent.mjs';
import {exactRefundIdentity} from './charipay-refund-result.mjs';
const digest=(domain,id)=>createHash('sha256').update(domain+'\0'+String(id),'utf8').digest('hex');
// Deterministic opaque fixture tokens in the existing LAB v4-shaped namespace.
// Not randomly generated UUIDv4, and never usable as production identifiers.
function fixtureUUID(domain,id){
 const h=digest(domain,id).slice(0,32).split('');h[12]='4';h[16]=((parseInt(h[16],16)&3)|8).toString(16);
 const s=h.join('');return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-');
}
export function correlateSandboxRefund(payment,refund){
 const intent=buildLabRefundIntent(payment,payment?.operationId);
 const id=exactRefundIdentity(refund,intent);
 // Only the explicit, observed R1 fields are authoritative for this narrow LAB contract.
 if(!id||refund.status!=='SUCCESS'||refund.originalOperationId!==intent.operationId||refund.refundAmount!==LAB_AMOUNT||refund.refundReference!==LAB_REFUND_REFERENCE)throw Error('REFUND_EVIDENCE_NOT_PROVEN');
 return Object.freeze({mode:'LAB_OBSERVATION_ONLY',orderId:LAB_ORDER,linkReference:LAB_LINK,currency:'MAD',amountMinor:14990,transactionId:fixtureUUID('factea-lab-payment',intent.operationId),paymentEventId:fixtureUUID('factea-lab-payment-event',intent.operationId),refundEventId:fixtureUUID('factea-lab-refund-event',id)});
}
