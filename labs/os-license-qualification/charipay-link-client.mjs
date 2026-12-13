// E3b preparation only: fixed-origin sandbox link transport. Never grants a licence.
// Provider contract: /en/api-docs/payment-links and /en/developpeurs.
import {createHash} from 'node:crypto';
import {sandboxKeyAllowed,CHARI_SANDBOX_ORIGIN} from './charipay-webhook.mjs';
const MAX_RESPONSE=256*1024;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Real sandbox returned an opaque reference without the documented pl_ prefix.
// Permit only a bounded ASCII path segment, never slash, percent, dot or control bytes.
function validReference(x){return typeof x==='string'&&x.length>=1&&x.length<=131&&!/[^A-Za-z0-9_-]/.test(x);}
function boundResponse(data,req){
 return data.currency==='MAD'&&data.externalId===req.externalId&&data.amount===req.body.amount;
}
function exactMinor(value){
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1||value>100000000)throw new Error('INVALID_LAB_AMOUNT');
 // Upper bound is a local safety restriction, not a provider limit.
 return value;
}
export function labPaymentLinkRequest({orderId,amountMinor}={}){
 if(typeof orderId!=='string'||!UUID.test(orderId))throw new Error('INVALID_LAB_ORDER');
 exactMinor(amountMinor);
 const externalId='factea-lab-'+orderId;
 // Stable across retries; changed amount requires a NEW immutable order ID.
 const idempotencyKey=createHash('sha256').update('factea-charipay-sandbox-link-v1:'+orderId).digest('hex');
 return Object.freeze({externalId,idempotencyKey,body:Object.freeze({amount:amountMinor/100,description:'FACTEA SANDBOX — test uniquement',singleUse:true,paymentMethod:'CARD',externalId})});
}
async function boundedJson(response){
 if(!response.body||!response.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new Error('INVALID_PROVIDER_RESPONSE');
 const reader=response.body.getReader();const chunks=[];let bytes=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_RESPONSE)throw new Error('PROVIDER_RESPONSE_TOO_LARGE');chunks.push(Buffer.from(value));}}
 finally{try{await reader.cancel()}catch{}reader.releaseLock();}
 let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw new Error('INVALID_PROVIDER_RESPONSE')}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('INVALID_PROVIDER_RESPONSE');
 return value;
}
export class ChariSandboxLinkClient {
 #key;#fetch;
 constructor({testKey,fetchImpl=globalThis.fetch}={}){
  if(!sandboxKeyAllowed(testKey)||typeof fetchImpl!=='function')throw new Error('SANDBOX_KEY_REQUIRED');
  this.#key=testKey;this.#fetch=fetchImpl;
 }
 async #request(path,method,body,idempotencyKey){
  const headers={'X-CHARI-PAY-API-KEY':this.#key,Accept:'application/json'};
  if(body){headers['Content-Type']='application/json';headers['Idempotency-Key']=idempotencyKey;}
  let response;
  try{response=await this.#fetch(CHARI_SANDBOX_ORIGIN+path,{method,headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),...(body?{body:JSON.stringify(body)}:{})});}
  catch{throw new Error('SANDBOX_TRANSPORT_FAILED');}
  if(!response||!((method==='POST'&&[200,201].includes(response.status))||(method==='GET'&&response.status===200)))throw new Error('SANDBOX_HTTP_REJECTED');
  return boundedJson(response);
 }
 async create(order){
  const req=labPaymentLinkRequest(order);
  const data=await this.#request('/v1/payment-links','POST',req.body,req.idempotencyKey);
  if(!validReference(data.reference)||!boundResponse(data,req))throw new Error('INVALID_LINK_RESPONSE');
  // No buyer redirect exposed until the provider response schema is confirmed.
  return Object.freeze({kind:'LINK_OBSERVATION_LAB_ONLY',reference:data.reference,externalId:req.externalId});
 }
 async read(reference,order){
  const req=labPaymentLinkRequest(order);
  if(!validReference(reference))throw new Error('INVALID_LINK_REFERENCE');
  const data=await this.#request('/v1/payment-links/'+reference,'GET');
  if(data.reference!==reference||!boundResponse(data,req)||typeof data.status!=='string'||! /^[A-Z_]{1,40}$/.test(data.status))throw new Error('INVALID_LINK_RESPONSE');
  // Status is observational; even PAID is not sufficient to grant rights.
  return Object.freeze({kind:'LINK_OBSERVATION_LAB_ONLY',reference,status:data.status});
 }
}
