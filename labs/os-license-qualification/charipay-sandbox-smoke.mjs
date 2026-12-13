// Explicitly triggered sandbox smoke; never charge, emit licences, or print secrets.
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {ChariSandboxLinkClient} from './charipay-link-client.mjs';
import {sandboxKeyAllowed} from './charipay-webhook.mjs';
const fail=code=>{console.error('CHARIPAY_SANDBOX_FAIL '+code);process.exitCode=1};
async function main(){
 const key=process.env.CHARIPAY_TEST_API_KEY;
 if(!sandboxKeyAllowed(key)){fail('MISSING_OR_INVALID_TEST_KEY');return;}
 const guard=JSON.parse(readFileSync(new URL('../../vercel.json',import.meta.url),'utf8'));
 if(guard.git.deploymentEnabled['qa/os-06a-bell']!==false){fail('DEPLOYMENT_GUARD');return;}
 const orderId=readFileSync(new URL('./charipay-sandbox.trigger',import.meta.url),'utf8').trim();
 const calls=[];
 const client=new ChariSandboxLinkClient({testKey:key,fetchImpl:async(url,opts)=>{
  // Observe only HTTP status and method, never headers, URL, body, or error text.
  const response=await fetch(url,opts);calls.push({method:opts.method,status:response.status});return response;
 }});
 try{
  const order={orderId,amountMinor:14990};
  const a=await client.create(order),b=await client.create(order),c=await client.read(a.reference);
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
