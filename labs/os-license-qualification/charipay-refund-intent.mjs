// E3j fixed synthetic refund intent; no network operation or entitlement authority.
import {exactSandboxTransactionDetail} from './charipay-transaction-envelope.mjs';
export const LAB_ORDER='7a2f83c1-31c2-4b82-996f-622b7a51df30';
export const LAB_LINK='PL-4FD13E3AB6';
export const LAB_AMOUNT=149.9;
export const LAB_REFUND_REFERENCE='factea-lab-refund-'+LAB_ORDER;
export function buildLabRefundIntent(detail,operationId){
 if(!exactSandboxTransactionDetail(detail,{operationId,reference:LAB_LINK,amount:LAB_AMOUNT}))throw Error('ORIGINAL_PAYMENT_NOT_PROVEN');
 return Object.freeze({operationId,refundReference:LAB_REFUND_REFERENCE,refundAmount:LAB_AMOUNT,reason:'CUSTOMER_CANCELLATION'});
}
