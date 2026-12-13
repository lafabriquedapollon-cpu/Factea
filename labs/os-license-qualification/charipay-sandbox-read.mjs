// E3d: single authenticated GET only. No payment mutation, no licence.
import {readFileSync} from 'node:fs';
import {ChariSandboxLinkClient} from './charipay-link-client.mjs';
import {sandboxKeyAllowed} from './charipay-webhook.mjs';
const fail=code=>{console.error('CHARIPAY_READ_FAIL '+code);process.exitCode=1};
async function main(){
 const key=process.env.CHARIPAY_TEST_API_KEY;
 if(!sandboxKeyAllowed(key))return fail('MISSING_OR_INVALID_TEST_KEY');
 const guard=JSON.parse(readFileSync(new URL('../../vercel.json',import.meta.url),'utf8'));
 if(guard.git.deploymentEnabled['qa/os-06a-bell']!==false)return fail('DEPLOYMENT_GUARD');
 const marker=JSON.parse(readFileSync(new URL('./charipay-sandbox.trigger',import.meta.url),'utf8'));
 if(marker.mode!=='READ_ONLY')return fail('INVALID_MODE');
 const order={orderId:marker.orderId,amountMinor:14990};
 let calls=0,usage=null;
 const client=new ChariSandboxLinkClient({testKey:key,fetchImpl:async(url,opts)=>{
  if(opts.method!=='GET'||++calls!==1)throw Error('GET_ONLY');
  const r=await fetch(url,opts);
  console.log('HTTP_STATUS '+r.status);
  if(r.status!==200||!r.body)return r;
  const reader=r.body.getReader(),chunks=[];let count=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>256*1024)throw Error('RESPONSE_TOO_LARGE');chunks.push(Buffer.from(value));}}
  finally{try{await reader.cancel()}catch{}reader.releaseLock();}
  const raw=Buffer.concat(chunks),data=JSON.parse(raw.toString('utf8'));
  usage=Number.isSafeInteger(data.useCount)&&data.useCount>=0?data.useCount:null;
  return new Response(raw,{status:r.status,headers:{'content-type':r.headers.get('content-type')??''}});
 }});
 try{
  const r=await client.read(marker.reference,order);
  const known=['ACTIVE','PAID','USED','CONSUMED','EXPIRED','CANCELLED','CANCELED','PENDING','INACTIVE','COMPLETED'];
  console.log('CHARIPAY_LINK_OBSERVATION '+JSON.stringify({status:known.includes(r.status)?r.status:'OTHER',useCount:usage,bindingExact:true,kind:r.kind}));
  if(calls!==1)return fail('UNEXPECTED_CALL_COUNT');
  console.log('CHARIPAY_READ_PASS observation only; transaction proof required');
 }catch(e){const codes=['SANDBOX_HTTP_REJECTED','SANDBOX_TRANSPORT_FAILED','INVALID_PROVIDER_RESPONSE','INVALID_LINK_RESPONSE','INVALID_LINK_REFERENCE'];fail(codes.includes(e?.message)?e.message:'READ_CONTRACT_FAILED');}
}
main().catch(()=>fail('LOCAL_PREFLIGHT_FAILED'));
