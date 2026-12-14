// Diagnostic-only bounded projection: never return payload, headers, error text or IDs in logs.
const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)||Number.isSafeInteger(x)&&x>0;
export function deliveryIdFromTest(value){
 const candidates=[value,value?.deliveryId,value?.id,value?.data?.deliveryId,value?.data?.id].filter(safeId).map(String);
 const unique=[...new Set(candidates)];return unique.length===1?unique[0]:null;
}
const statusValues=new Set(['PENDING','QUEUED','PROCESSING','IN_PROGRESS','RETRYING','RETRY','FAILED','SUCCESS','SUCCEEDED','DELIVERED','DEAD','DEAD_LETTER','CANCELED','CANCELLED','SENT','ERROR']);
export function deliveryDiagnostic(value){
 const result={rootType:Array.isArray(value)?'array':value===null?'null':typeof value};
 for(const [label,o] of [['root',value],['data',value?.data]]){
  if(!o||typeof o!=='object'||Array.isArray(o))continue;
  const facts={fieldCount:Object.keys(o).length};
  for(const k of ['status','deliveryStatus','state'])if(Object.hasOwn(o,k))facts[k]=typeof o[k]==='string'&&statusValues.has(o[k].toUpperCase())?o[k].toUpperCase():'OTHER';
  for(const k of ['attemptCount','attempts','attempt','retryCount','lastHttpStatus','lastStatusCode','httpStatus','httpStatusCode','responseStatus','responseStatusCode','lastResponseCode','lastResponseStatus'])if(Object.hasOwn(o,k))facts[k]=Number.isSafeInteger(o[k])&&o[k]>=0&&o[k]<=999?o[k]:'OTHER';
  for(const k of ['nextAttemptAt','nextRetryAt','lastAttemptAt','lastError','error','errorMessage','payload','body','requestBody','responseBody'])if(Object.hasOwn(o,k))facts[k+'Present']=o[k]!==null&&o[k]!==undefined;
  result[label]=facts;
 }
 return result;
}
export function inboundDiagnostic(rawHeaders,status){
 const headers=new Set();
 for(let i=0;i<(rawHeaders?.length??0);i+=2)if(typeof rawHeaders[i]==='string')headers.add(rawHeaders[i].toLowerCase());
 return {status,signature:headers.has('x-chari-signature'),timestamp:headers.has('x-chari-timestamp'),eventId:headers.has('chari-event-id'),eventType:headers.has('chari-event-type'),deliveryId:headers.has('chari-webhook-id')};
}
