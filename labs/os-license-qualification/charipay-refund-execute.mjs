// E3k: owner-authorized full refund of exactly one synthetic payment. No real money or licence.
import {readFileSync} from 'node:fs';
import {sandboxKeyAllowed,CHARI_SANDBOX_ORIGIN} from './charipay-webhook.mjs';
import {boundedTransactionRows,selectTransactionForDetail} from './charipay-transaction-envelope.mjs';
import {buildLabRefundIntent,LAB_ORDER,LAB_LINK,LAB_AMOUNT,LAB_REFUND_REFERENCE} from './charipay-refund-intent.mjs';
import {refundFacts,exactRefundIdentity} from './charipay-refund-result.mjs';
async function main(){
 const marker=JSON.parse(readFileSync(new URL('./charipay-sandbox.trigger',import.meta.url),'utf8'));
 const guard=JSON.parse(readFileSync(new URL('../../vercel.json',import.meta.url),'utf8'));
 const txKey=process.env.CHARIPAY_TEST_API_KEY;
 const refundKey=process.env.CHARIPAY_REFUND_TEST_API_KEY;
 if(marker.mode!=='REFUND_EXECUTE_SANDBOX_ONCE'||marker.authorizedAmount!==LAB_AMOUNT||marker.orderId!==LAB_ORDER||marker.reference!==LAB_LINK||process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!=='lafabriquedapollon-cpu/Factea'||process.env.GITHUB_REF!=='refs/heads/qa/os-06a-bell'||guard.git.deploymentEnabled['qa/os-06a-bell']!==false||!sandboxKeyAllowed(txKey)||!sandboxKeyAllowed(refundKey))throw Error('LAB_GUARD');
 async function read(key,path,label,allowed=[200],body){
  const r=await fetch(CHARI_SANDBOX_ORIGIN+path,{method:body?'POST':'GET',headers:{'X-CHARI-PAY-API-KEY':key,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  console.log(label+' '+r.status);
  if(!allowed.includes(r.status)){await r.body?.cancel();throw Error([401,403].includes(r.status)?'REFUND_READ_PERMISSION_REQUIRED':'HTTP_REJECTED');}
  if(r.status===404){await r.body?.cancel();return {status:404};}
  if(!r.body||!r.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error('JSON_REQUIRED');
  const reader=r.body.getReader(),chunks=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>256*1024)throw Error('BODY_LIMIT');chunks.push(Buffer.from(value));}}
  finally{try{await reader.cancel()}catch{}reader.releaseLock();}
  return {status:r.status,data:JSON.parse(Buffer.concat(chunks).toString('utf8'))};
 }
 const params=new URLSearchParams({search:LAB_LINK,type:'PAYMENT',page:'0',size:'10',limit:'10'});
 const list=await read(txKey,'/v1/transactions?'+params,'REFUND_ORIGINAL_LIST_HTTP');
 const rows=boundedTransactionRows(list.data);
 const selected=selectTransactionForDetail(rows,x=>x?.externalReference===LAB_LINK,x=>Number.isSafeInteger(x?.operationId)&&x.operationId>0&&x.status==='SUCCESS'&&x.type==='PAYMENT'&&x.currency==='MAD'&&x.amount===LAB_AMOUNT);
 if(!selected)throw Error('ORIGINAL_CANDIDATE_NOT_UNIQUE');
 const detail=await read(txKey,'/v1/transactions/'+selected.row.operationId,'REFUND_ORIGINAL_DETAIL_HTTP');
 const intent=buildLabRefundIntent(detail.data,selected.row.operationId);
 console.log('REFUND_INTENT_PROVEN '+JSON.stringify({originalExact:true,amountExact:intent.refundAmount===LAB_AMOUNT,referenceDeterministic:intent.refundReference===LAB_REFUND_REFERENCE}));
 console.log('REFUND_DEDICATED_KEY_CONFIGURED '+Boolean(process.env.CHARIPAY_REFUND_TEST_API_KEY));
 const before=await read(refundKey,'/v1/refunds?page=0&size=1','REFUND_LIST_HTTP');
 const prior=await read(refundKey,'/v1/refunds/'+LAB_REFUND_REFERENCE,'REFUND_REFERENCE_HTTP',[200,404]);
 if(prior.status===200){
  const d=prior.data;
  console.log('REFUND_REFERENCE_ALREADY_EXISTS '+JSON.stringify({referenceExact:d?.refundReference===LAB_REFUND_REFERENCE,operationExact:d?.operationId===intent.operationId,status:['PENDING','SUCCESS','FAILED'].includes(d?.status)?d.status:'OTHER'}));
  throw Error('EXISTING_REFUND_REVIEW_REQUIRED');
 }
 // A first execution must observe an empty refund page; any pre-existing record is a manual review gate.
 const arrays=[before.data,before.data?.data,before.data?.content,before.data?.items,before.data?.data?.content].filter(Array.isArray);
 const unique=[...new Set(arrays)];
 const totals=[before.data?.totalElements,before.data?.total,before.data?.data?.totalElements,before.data?.data?.total].filter(x=>x!==undefined);
 const more=before.data?.hasMore===true||before.data?.data?.hasMore===true||before.data?.last===false||before.data?.data?.last===false;
 console.log('REFUND_LIST_EMPTY_CHECK '+JSON.stringify({arrayCount:unique.length,empty:unique.length===1&&unique[0].length===0,totalsZero:totals.every(x=>x===0),more}));
 if(unique.length!==1||unique[0].length!==0||totals.some(x=>x!==0)||more)throw Error('REFUND_HISTORY_REVIEW_REQUIRED');
 // No retries of a failed or uncertain POST. Subsequent runs stop at existing reference.
 const created=await read(refundKey,'/v1/refunds','REFUND_CREATE_HTTP',[200,202],intent);
 console.log('REFUND_CREATE_OBSERVATION '+JSON.stringify(refundFacts(created.data,intent)));
 if(created.status!==202)throw Error('REFUND_ALREADY_EXISTS_REVIEW_REQUIRED');
 const observed=await read(refundKey,'/v1/refunds/'+LAB_REFUND_REFERENCE,'REFUND_AFTER_CREATE_HTTP');
 console.log('REFUND_AFTER_CREATE_OBSERVATION '+JSON.stringify(refundFacts(observed.data,intent)));
 const id=exactRefundIdentity(observed.data,intent);
 if(!id)throw Error('REFUND_RESULT_BINDING_NOT_PROVEN');
 // Documented replay is the same immutable request, never a new reference.
 const replay=await read(refundKey,'/v1/refunds','REFUND_REPLAY_HTTP',[200],intent);
 console.log('REFUND_REPLAY_OBSERVATION '+JSON.stringify(refundFacts(replay.data,intent)));
 if(exactRefundIdentity(replay.data,intent)!==id)throw Error('REFUND_REPLAY_BINDING_NOT_PROVEN');
 const final=await read(refundKey,'/v1/refunds/'+LAB_REFUND_REFERENCE,'REFUND_FINAL_HTTP');
 console.log('REFUND_FINAL_OBSERVATION '+JSON.stringify(refundFacts(final.data,intent)));
 if(exactRefundIdentity(final.data,intent)!==id)throw Error('REFUND_RESULT_BINDING_NOT_PROVEN');
 console.log('REFUND_IDEMPOTENCE_PASS same reference and refund ID; LAB_ONLY');
 if(final.data.status!=='SUCCESS')throw Error('REFUND_SETTLEMENT_PENDING');
 console.log('REFUND_SANDBOX_PASS exact successful refund; no licence');
}
main().catch(e=>{const allowed=new Set(['REFUND_HISTORY_REVIEW_REQUIRED','REFUND_ALREADY_EXISTS_REVIEW_REQUIRED','REFUND_RESULT_BINDING_NOT_PROVEN','REFUND_REPLAY_BINDING_NOT_PROVEN','REFUND_SETTLEMENT_PENDING','LAB_GUARD','ORIGINAL_PAYMENT_NOT_PROVEN','ORIGINAL_CANDIDATE_NOT_UNIQUE','TX_LIST_CONTRACT_UNKNOWN','REFUND_READ_PERMISSION_REQUIRED','HTTP_REJECTED','JSON_REQUIRED','BODY_LIMIT','EXISTING_REFUND_REVIEW_REQUIRED']);console.error('REFUND_EXECUTE_FAIL '+(allowed.has(e?.message)?e.message:'NETWORK_OR_CONTRACT_FAILURE'));process.exitCode=1;});
