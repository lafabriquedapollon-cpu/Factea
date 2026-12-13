// E3e real sandbox transaction discovery. Read-only and non-authoritative.
import {readFileSync} from 'node:fs';
import {sandboxKeyAllowed,CHARI_SANDBOX_ORIGIN} from './charipay-webhook.mjs';
import {distinctTransactionArrays,boundedTransactionRows,selectTransactionForDetail} from './charipay-transaction-envelope.mjs';
const fail=code=>{console.error('CHARIPAY_TX_FAIL '+code);process.exitCode=1};
const statusSet=new Set(['SUCCESS','PENDING','PENDING_3DS','FAILED','CANCELED']);
const typeSet=new Set(['PAYMENT','REFUND','BILL_PAYMENT','BANK_TRANSFER']);
async function main(){
 const key=process.env.CHARIPAY_TEST_API_KEY;
 if(!sandboxKeyAllowed(key))return fail('MISSING_OR_INVALID_TEST_KEY');
 const guard=JSON.parse(readFileSync(new URL('../../vercel.json',import.meta.url),'utf8'));
 if(guard.git.deploymentEnabled['qa/os-06a-bell']!==false)return fail('DEPLOYMENT_GUARD');
 const marker=JSON.parse(readFileSync(new URL('./charipay-sandbox.trigger',import.meta.url),'utf8'));
 if(marker.mode!=='TRANSACTION_READ_ONLY'||marker.reference!=='PL-4FD13E3AB6'||marker.orderId!=='7a2f83c1-31c2-4b82-996f-622b7a51df30')return fail('INVALID_SCOPE');
 const externalId='factea-lab-'+marker.orderId;
 async function read(path){
  const r=await fetch(CHARI_SANDBOX_ORIGIN+path,{method:'GET',headers:{'X-CHARI-PAY-API-KEY':key,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  console.log('TX_HTTP_STATUS '+r.status);
  if(r.status!==200||!r.body||!r.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error('TX_HTTP_REJECTED');
  const reader=r.body.getReader(),chunks=[];let count=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>256*1024)throw Error('TX_RESPONSE_TOO_LARGE');chunks.push(Buffer.from(value));}}
  finally{try{await reader.cancel()}catch{}reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }
 const params=new URLSearchParams({search:marker.reference,type:'PAYMENT',page:'0',size:'10',limit:'10'});
 const data=await read('/v1/transactions?'+params);
 const arrays=distinctTransactionArrays(data);
 console.log('TX_LIST_SHAPE '+JSON.stringify({rootArray:Array.isArray(data),content:Array.isArray(data?.content),items:Array.isArray(data?.items),dataArray:Array.isArray(data?.data),resultObject:!!data?.result,hasMore:data?.hasMore===true,arrayCount:arrays.length}));
 let rows;try{rows=boundedTransactionRows(data)}catch{return fail('TX_LIST_CONTRACT_UNKNOWN')}
 const linkFields=['paymentLinkReference','linkReference','reference'];
 function facts(x){
  if(!x||typeof x!=='object'||Array.isArray(x))return {invalid:true};
  return {operationIdSafe:Number.isSafeInteger(x.operationId)&&x.operationId>0,status:statusSet.has(x.status)?x.status:'OTHER',type:typeSet.has(x.type)?x.type:'OTHER',amountExact:x.amount===149.9,currencyMAD:x.currency==='MAD',linkMatch:linkFields.filter(k=>x[k]===marker.reference),externalIdMatch:x.externalId===externalId,hasPaymentLink:!!x.paymentLink&&typeof x.paymentLink==='object',nestedLinkMatch:x.paymentLink?.reference===marker.reference,nestedExternalMatch:x.paymentLink?.externalId===externalId};
 }
 const exactMatch=x=>{const a=facts(x);return Boolean(a.linkMatch?.length||a.externalIdMatch||a.nestedLinkMatch||a.nestedExternalMatch)};
 const eligible=x=>{const a=facts(x);return a.operationIdSafe&&a.status==='SUCCESS'&&a.type==='PAYMENT'&&a.amountExact&&a.currencyMAD};
 const matches=rows.filter(exactMatch);
 console.log('TX_LIST_OBSERVATION '+JSON.stringify({count:rows.length,rows:rows.map(facts),exactIdentifierMatches:matches.length}));
 const selected=selectTransactionForDetail(rows,exactMatch,eligible);
 if(!selected)return fail('TX_DETAIL_CANDIDATE_NOT_UNIQUE');
 console.log('TX_DETAIL_CANDIDATE '+JSON.stringify({listExact:selected.listExact,diagnosticOnly:!selected.listExact}));
 const id=selected.row.operationId;
 const response=await read('/v1/transactions/'+id);
 // Inspect fixed field names only, never values. Additional names are diagnostic, not authority.
 function diagnostic(x,depth=0){
  if(!x||typeof x!=='object'||Array.isArray(x))return {type:Array.isArray(x)?'array':x===null?'null':typeof x};
  const result={fieldCount:Object.keys(x).length};
  for(const k of ['operationId','status','type','amount','currency','reference','paymentLinkReference','linkReference','externalId','orderId','orderReference','externalReference','saleReference','merchantReference','paymentReference','transactionReference','sourceReference','metadata','paymentLink','payment','sale','order','data','result','transaction','details']){
   if(!Object.hasOwn(x,k))continue;
   const value=x[k];result[k]={type:Array.isArray(value)?'array':value===null?'null':typeof value,linkExact:value===marker.reference,externalExact:value===externalId,orderExact:value===marker.orderId};
   if(depth<2&&value&&typeof value==='object'&&!Array.isArray(value))result[k].nested=diagnostic(value,depth+1);
  }
  return result;
 }
 console.log('TX_DETAIL_SHAPE '+JSON.stringify(diagnostic(response)));
 const detail=response;
 const a=facts(detail);
 console.log('TX_DETAIL_OBSERVATION '+JSON.stringify({...a,sameOperationId:detail?.operationId===id}));
 // Never sign or grant from this diagnostic; require exact identifiers again in detail.
 if(detail?.operationId!==id||a.status!=='SUCCESS'||a.type!=='PAYMENT'||!a.amountExact||!a.currencyMAD||!(a.linkMatch?.length||a.externalIdMatch||a.nestedLinkMatch||a.nestedExternalMatch))return fail('TX_DETAIL_NOT_PROVEN');
 console.log('CHARIPAY_TX_PASS exact transaction observed; LAB_ONLY; no licence');
}
main().catch(()=>fail('TX_READ_OR_CONTRACT_FAILED'));
