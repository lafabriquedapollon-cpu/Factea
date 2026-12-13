// LAB transaction list envelope discovery; preserve distinct-envelope rejection.
// Deduplicate by object identity, never by contents.
export function distinctTransactionArrays(data){
 const objects=[data,data?.data,data?.result].filter(x=>x&&typeof x==='object');
 return [...new Set(objects.flatMap(x=>Array.isArray(x)?[x]:['content','items','transactions','results','data'].filter(k=>Array.isArray(x[k])).map(k=>x[k])))];
}
export function boundedTransactionRows(data){
 const arrays=distinctTransactionArrays(data);
 if(arrays.length!==1||arrays[0].length>10)throw new Error('TX_LIST_CONTRACT_UNKNOWN');
 return arrays[0];
}

// Selection for read-only diagnosis, never evidence of payment ownership.
export function selectTransactionForDetail(rows,exactMatch,eligible){
 const matches=rows.filter(exactMatch);
 if(matches.length===1&&eligible(matches[0]))return {row:matches[0],listExact:true};
 if(matches.length!==0||rows.length!==1||!eligible(rows[0]))return null;
 return {row:rows[0],listExact:false};
}

// Observed sandbox detail contract; not a production entitlement authority.
export function exactSandboxTransactionDetail(detail,{operationId,reference,amount}={}){
 return !!detail&&typeof detail==='object'&&!Array.isArray(detail)&&
 Number.isSafeInteger(operationId)&&operationId>0&&detail.operationId===operationId&&
 typeof reference==='string'&&reference.length>0&&reference.length<=131&&!/[^A-Za-z0-9_-]/.test(reference)&&
 typeof amount==='number'&&Number.isFinite(amount)&&amount>0&&
 Object.hasOwn(detail,'externalReference')&&detail.externalReference===reference&&
 detail.status==='SUCCESS'&&detail.type==='PAYMENT'&&detail.currency==='MAD'&&detail.amount===amount;
}
