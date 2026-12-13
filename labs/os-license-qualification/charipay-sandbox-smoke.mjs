// Explicitly triggered sandbox smoke; never charge, emit licences, or print secrets.
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {ChariSandboxLinkClient} from './charipay-link-client.mjs';
import {sandboxKeyAllowed} from './charipay-webhook.mjs';
const fail=code=>{console.error('CHARIPAY_SANDBOX_FAIL '+code);process.exitCode=1};
// Diagnostic only: fixed field names and types/booleans; never print response values.
function shape(value,depth=0){
 if(!value||typeof value!=='object'||Array.isArray(value))return {type:Array.isArray(value)?'array':value===null?'null':typeof value};
 const result={type:'object',fieldCount:Object.keys(value).length};
 for(const field of ['reference','id','currency','status','amount','externalId','payUrl','paymentLinkReference','linkReference','data','result','paymentLink','link','payload','content']){
  if(!Object.hasOwn(value,field))continue;
  const x=value[field];result[field]={type:x===null?'null':Array.isArray(x)?'array':typeof x};
  if(field==='reference'||field==='id'||field.endsWith('Reference'))Object.assign(result[field],{documentedPrefix:typeof x==='string'&&x.startsWith('pl_'),acceptedFormat:typeof x==='string'&&x.length>=1&&x.length<=131&&!/[^A-Za-z0-9_-]/.test(x)});
  if(field==='currency')result[field].isMAD=x==='MAD';
  if(field==='status')result[field].isACTIVE=x==='ACTIVE';
  if(depth<2&&x&&typeof x==='object'&&!Array.isArray(x))result[field].shape=shape(x,depth+1);
 }
 return result;
}
async function observeResponse(response){
 // Read only bounded JSON success responses, reconstruct for original strict client.
 if(![200,201].includes(response.status)||!response.body||!response.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return response;
 const reader=response.body.getReader(),chunks=[];let count=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>256*1024)throw new Error('PROVIDER_RESPONSE_TOO_LARGE');chunks.push(Buffer.from(value));}}
 finally{try{await reader.cancel()}catch{}reader.releaseLock();}
 const raw=Buffer.concat(chunks);let parsed;
 try{parsed=JSON.parse(raw.toString('utf8'));console.log('CHARIPAY_RESPONSE_SHAPE '+JSON.stringify(shape(parsed)));}catch{console.log('CHARIPAY_RESPONSE_SHAPE INVALID_JSON');}
 return new Response(raw,{status:response.status,headers:{'content-type':response.headers.get('content-type')}});
}
async function main(){
 const key=process.env.CHARIPAY_TEST_API_KEY;
 if(!sandboxKeyAllowed(key)){fail('MISSING_OR_INVALID_TEST_KEY');return;}
 const guard=JSON.parse(readFileSync(new URL('../../vercel.json',import.meta.url),'utf8'));
 if(guard.git.deploymentEnabled['qa/os-06a-bell']!==false){fail('DEPLOYMENT_GUARD');return;}
 const orderId=readFileSync(new URL('./charipay-sandbox.trigger',import.meta.url),'utf8').trim();
 const calls=[];
 const client=new ChariSandboxLinkClient({testKey:key,fetchImpl:async(url,opts)=>{
  // Observe only HTTP status/method and allowlisted schema facts; never values.
  const response=await fetch(url,opts);calls.push({method:opts.method,status:response.status});return observeResponse(response);
 }});
 try{
  const order={orderId,amountMinor:14990};
  const a=await client.create(order),b=await client.create(order),c=await client.read(a.reference,order);
  assert.equal(a.reference,b.reference);
  assert.equal(c.reference,a.reference);
  assert.equal(c.status,'ACTIVE');
  assert.equal(c.kind,'LINK_OBSERVATION_LAB_ONLY');
  assert.equal(calls.length,3);
  console.log('CHARIPAY_SANDBOX_PASS create/replay/read same reference; ACTIVE; LAB_ONLY; no payment');
 }catch(err){
  const allowed=new Set(['SANDBOX_HTTP_REJECTED','SANDBOX_TRANSPORT_FAILED','INVALID_PROVIDER_RESPONSE','INVALID_LINK_RESPONSE','PROVIDER_RESPONSE_TOO_LARGE','INVALID_LAB_ORDER','INVALID_LAB_AMOUNT','INVALID_LINK_REFERENCE']);
  fail(allowed.has(err?.message)?err.message:'CONTRACT_ASSERTION_FAILED');
 }finally{console.log('HTTP_OBSERVATIONS '+JSON.stringify(calls));}
}
main().catch(()=>fail('LOCAL_PREFLIGHT_FAILED'));
