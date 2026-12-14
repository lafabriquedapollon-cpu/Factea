// Refund response discovery is deliberately conservative; no licence authority.
const safeId=x=>Number.isSafeInteger(x)&&x>0||typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const statuses=new Set(['PENDING','SUCCESS','FAILED']);
const refFields=['refundReference','reference'], opFields=['originalOperationId','paymentOperationId','operationId'], amountFields=['refundAmount','amount'], idFields=['refundId','id'];
function matching(x,fields,expected){return fields.filter(k=>Object.hasOwn(x,k)&&x[k]===expected);}
export function refundFacts(x,intent){
 if(!x||typeof x!=='object'||Array.isArray(x))return {invalid:true};
 return {fieldCount:Object.keys(x).length,status:statuses.has(x.status)?x.status:'OTHER',referenceMatches:matching(x,refFields,intent.refundReference),originalMatches:matching(x,opFields,intent.operationId),amountMatches:matching(x,amountFields,intent.refundAmount),currencyMAD:x.currency==='MAD',currencyPresent:Object.hasOwn(x,'currency'),refundIdFields:idFields.filter(k=>safeId(x[k]))};
}
export function exactRefundIdentity(x,intent){
 const f=refundFacts(x,intent);
 if(!f.referenceMatches?.includes('refundReference')||!f.originalMatches?.some(k=>k==='originalOperationId'||k==='paymentOperationId'||k==='operationId')||!f.amountMatches?.length||!f.currencyMAD||!['PENDING','SUCCESS'].includes(f.status)||!safeId(x.refundId))return null;
 // Explicit original-operation fields, if present, must agree; never substitute refund ID.
 if(['originalOperationId','paymentOperationId'].some(k=>Object.hasOwn(x,k)&&x[k]!==intent.operationId))return null;
 if(amountFields.some(k=>Object.hasOwn(x,k)&&x[k]!==intent.refundAmount))return null;
 return String(x.refundId);
}
