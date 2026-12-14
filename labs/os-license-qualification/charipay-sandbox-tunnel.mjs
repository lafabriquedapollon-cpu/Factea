// E3i: ephemeral GitHub-hosted sandbox only. Never grants, charges or reads business records.
// The temporary HTTPS tunnel exposes only the LAB webhook receiver.
// Provider endpoints: https://charipay.ma/fr/api-docs/webhooks
import {spawn} from 'node:child_process';
import {randomBytes,createHmac} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LabChariInbox} from './charipay-webhook-inbox.mjs';
import {createLabWebhookReceiver,LAB_WEBHOOK_PATH} from './charipay-webhook-http.mjs';
import {sandboxKeyAllowed,CHARI_SANDBOX_ORIGIN} from './charipay-webhook.mjs';
import {awaitQuickTunnelDNS} from './charipay-tunnel-dns.mjs';
import {deliveryIdFromTest,deliveryDiagnostic,inboundDiagnostic} from './charipay-delivery-diagnostic.mjs';
const API='/api/v1/partner/webhooks/endpoints';
const EVENTS='/api/v1/partner/webhooks/events';
const MAX=256*1024;
function safeId(x){return (Number.isSafeInteger(x)&&x>0)||(typeof x==='string'&&x.length>0&&x.length<=128&&!/[^A-Za-z0-9_-]/.test(x));}
function deadline(p,ms,code){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(code)),ms);})]).finally(()=>clearTimeout(timer));}
async function readJSON(r){
 if(!r.body||!r.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error('PROVIDER_JSON_REQUIRED');
 const reader=r.body.getReader(),chunks=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX)throw Error('PROVIDER_RESPONSE_LIMIT');chunks.push(Buffer.from(value));}}
 finally{try{await reader.cancel()}catch{}reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function startTunnel(localOrigin,binary,home){
 // Explicitly exclude ChariPay credentials and GitHub runner secrets from child environment.
 const child=spawn(binary,['tunnel','--no-autoupdate','--protocol','http2','--url',localOrigin],{env:{PATH:process.env.PATH,HOME:home,TMPDIR:home},stdio:['ignore','pipe','pipe']});
 let output='',origin,registered=false;
 const ready=new Promise((resolve,reject)=>{
  const ingest=b=>{
   output=(output+b.toString('utf8')).slice(-16384);
   const m=output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/);
   if(m&&!origin){origin=m[0];console.log('TUNNEL_URL_ASSIGNED');}
   if(!registered&&/Registered tunnel connection/i.test(output)){registered=true;console.log('TUNNEL_EDGE_REGISTERED');}
   if(origin&&registered)resolve(origin);
  };
  child.stdout.on('data',ingest);child.stderr.on('data',ingest);
  child.once('error',()=>reject(Error('TUNNEL_START_FAILED')));
  child.once('exit',()=>reject(Error('TUNNEL_EXITED')));
 });
 return {child,ready:deadline(ready,45000,'TUNNEL_READINESS_TIMEOUT')};
}
async function main(){
 const marker=JSON.parse(readFileSync(new URL('./charipay-sandbox.trigger',import.meta.url),'utf8'));
 const guard=JSON.parse(readFileSync(new URL('../../vercel.json',import.meta.url),'utf8'));
 const key=process.env.CHARIPAY_WEBHOOK_TEST_API_KEY||process.env.CHARIPAY_TEST_API_KEY;
 if(marker.mode!=='WEBHOOK_TUNNEL_TEST'||process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!=='lafabriquedapollon-cpu/Factea'||process.env.GITHUB_REF!=='refs/heads/qa/os-06a-bell'||guard.git.deploymentEnabled['qa/os-06a-bell']!==false||!sandboxKeyAllowed(key))throw Error('LAB_GUARD');
 const binary=process.env.FACTEA_CLOUDFLARED;
 if(!binary)throw Error('TUNNEL_BINARY_MISSING');
 const dir=mkdtempSync(join(tmpdir(),'factea-webhook-ci-'));
 let inbox,receiver,tunnel,endpointId,endpointCreated=false,secret=randomBytes(32).toString('hex'),providerPhase=false,notify;
 let providerObservations=0,cleanupOK=true,stage='LOCAL_START',inboundCount=0,observedDeliveryId=null;
 const event=new Promise(resolve=>{notify=resolve;});
 const api=async(method,path,body)=>{
  const r=await fetch(CHARI_SANDBOX_ORIGIN+path,{method,headers:{'X-CHARI-PAY-API-KEY':key,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),...(body?{body:JSON.stringify(body)}:{})});
  console.log('WEBHOOK_API '+method+' '+r.status);
  return r;
 };
 try{
  // Prove tunnel independently, without disclosing its URL or provider data.
  inbox=new LabChariInbox(join(dir,'inbox.sqlite'));
  const adapter={admit(args){
   const result=inbox.admit({...args,secret});
   if(providerPhase){
    inboundCount++;
    if(inboundCount<=8)console.log('PROVIDER_INBOUND '+JSON.stringify(inboundDiagnostic(args.rawHeaders,result.status)));
    if(result.kind==='OBSERVED_LAB_ONLY'){
     providerObservations++;
     const ids=[];for(let i=0;i<args.rawHeaders.length;i+=2)if(args.rawHeaders[i].toLowerCase()==='chari-webhook-id')ids.push(args.rawHeaders[i+1]);
     if(ids.length===1)observedDeliveryId=ids[0];
     notify();
    }
   }
   return result;
  }};
  receiver=createLabWebhookReceiver({inbox:adapter,secret:'local-placeholder-not-authority'});
  const local=await receiver.start();
  const localProbe=await fetch(local,{method:'GET',redirect:'error',signal:AbortSignal.timeout(5000)});
  console.log('LOCAL_HTTP_STATUS '+localProbe.status);await localProbe.body?.cancel();
  if(localProbe.status!==405)throw Error('LOCAL_PROBE_FAILED');
  stage='API_PERMISSION_PREFLIGHT';
  const preflight=await api('GET',API+'?page=0&size=1');
  await preflight.body?.cancel();
  console.log('WEBHOOK_PERMISSION_PREFLIGHT '+(preflight.status===200?'PASS':([401,403].includes(preflight.status)?'DENIED':'OTHER')));
  stage='TUNNEL_START';
  tunnel=startTunnel(new URL(local).origin,binary,dir);
  const origin=await tunnel.ready;
  stage='DNS_READINESS';
  const dnsAttempts=await deadline(awaitQuickTunnelDNS(origin),45000,'TUNNEL_DNS_NOT_READY');
  console.log('TUNNEL_DNS_READY attempts='+dnsAttempts);
  stage='HTTPS_PROBE';
  const url=origin+LAB_WEBHOOK_PATH;
  const body=Buffer.from('{"Test":true,"source":"FACTEA_SYNTHETIC_TUNNEL_PROBE"}');
  const timestamp=String(Date.now()),signature=createHmac('sha256',secret).update(timestamp+'.').update(body).digest('hex');
  const probe=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-CHARI-SIGNATURE':signature,'X-CHARI-TIMESTAMP':timestamp,'Chari-Event-Id':'factea-probe-'+randomBytes(8).toString('hex'),'Chari-Event-Type':'payment.succeeded'},body,redirect:'error',signal:AbortSignal.timeout(10000)});
  console.log('TUNNEL_HTTP_STATUS '+probe.status);
  await probe.body?.cancel();
  if(probe.status!==200||inbox.count()!==1)throw Error('TUNNEL_PROBE_FAILED');
  console.log('HTTPS_TUNNEL_PASS synthetic signed POST, persisted; not provider delivery');
  stage='API_PERMISSION_VERDICT';
  if(preflight.status===401||preflight.status===403)throw Error('WEBHOOK_API_PERMISSION_REQUIRED');
  if(preflight.status!==200)throw Error('WEBHOOK_LIST_PREFLIGHT_FAILED');
  stage='ENDPOINT_CREATE';
  const created=await api('POST',API,{url,description:'FACTEA temporary sandbox CI '+process.env.GITHUB_RUN_ID,enabledEvents:['payment.succeeded'],enabled:true});
  if(created.status===401||created.status===403){await created.body?.cancel();throw Error('WEBHOOK_API_PERMISSION_REQUIRED');}
  if(![200,201].includes(created.status)){await created.body?.cancel();throw Error('WEBHOOK_CREATE_REJECTED');}
  endpointCreated=true;
  const data=await readJSON(created);
  // Only use the exact ID returned by this creation for cleanup. No listing/deleting other endpoints.
  if(safeId(data?.id))endpointId=data.id;
  if(endpointId===undefined||typeof data.signingSecret!=='string'||!/^whsec_[A-Za-z0-9_-]+$/.test(data.signingSecret))throw Error('WEBHOOK_CREATE_CONTRACT_UNKNOWN');
  secret=data.signingSecret;providerPhase=true;
  stage='PROVIDER_TEST';
  const test=await api('POST',API+'/'+endpointId+'/test');
  if(![200,201,202,204].includes(test.status)){await test.body?.cancel();throw Error('WEBHOOK_TEST_REJECTED');}
  let deliveryId=null;
  try{deliveryId=deliveryIdFromTest(await readJSON(test));}catch{await test.body?.cancel().catch(()=>{});}
  console.log('TEST_DELIVERY_ID_PRESENT '+Boolean(deliveryId));
  stage='PROVIDER_DELIVERY';
  let deliveryTimedOut=false;
  try{await deadline(event,85000,'PROVIDER_DELIVERY_TIMEOUT');}catch(e){if(e?.message!=='PROVIDER_DELIVERY_TIMEOUT')throw e;deliveryTimedOut=true;}
  console.log('PROVIDER_INBOUND_COUNT '+Math.min(inboundCount,999));
  if(deliveryId){
   try{
    const detail=await api('GET',EVENTS+'/'+deliveryId);
    if(detail.status===200)console.log('PROVIDER_DELIVERY_DIAGNOSTIC '+JSON.stringify(deliveryDiagnostic(await readJSON(detail))));
    else await detail.body?.cancel();
   }catch{console.log('PROVIDER_DELIVERY_DIAGNOSTIC_UNAVAILABLE');}
  }
  if(deliveryTimedOut)throw Error('PROVIDER_DELIVERY_TIMEOUT');
  if(providerObservations!==1||inbox.count()!==2)throw Error('PROVIDER_OBSERVATION_COUNT');
  if(!deliveryId||observedDeliveryId!==deliveryId)throw Error('PROVIDER_DELIVERY_BINDING_NOT_PROVEN');
  console.log('CHARIPAY_WEBHOOK_TEST_PASS real signed provider test; persisted; LAB_ONLY');
 }catch(e){
  const safe=new Set(['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','UND_ERR_HEADERS_TIMEOUT','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE']);
  const c=e?.cause?.code??e?.code;
  console.log('E3I_DIAGNOSTIC '+JSON.stringify({stage,networkCode:safe.has(c)?c:'OTHER',timeout:e?.name==='TimeoutError',aborted:e?.name==='AbortError'}));
  throw e;
 }finally{
  if(endpointId!==undefined){
   try{const r=await api('DELETE',API+'/'+endpointId);await r.body?.cancel();cleanupOK=[200,204,404].includes(r.status);}catch{cleanupOK=false;}
  }else if(endpointCreated)cleanupOK=false;
  providerPhase=false;
  if(tunnel){tunnel.child.kill('SIGTERM');}
  try{await receiver?.close();}finally{inbox?.close();rmSync(dir,{recursive:true,force:true});}
  console.log('WEBHOOK_ENDPOINT_CLEANUP '+(cleanupOK?'PASS_OR_NOT_CREATED':'MANUAL_CLEANUP_REQUIRED'));
  if(!cleanupOK)throw Error('WEBHOOK_CLEANUP_REQUIRED');
 }
}
main().catch(e=>{const allowed=new Set(['LAB_GUARD','TUNNEL_BINARY_MISSING','TUNNEL_START_FAILED','TUNNEL_EXITED','TUNNEL_READINESS_TIMEOUT','TUNNEL_DNS_NOT_READY','TUNNEL_ORIGIN_INVALID','LOCAL_PROBE_FAILED','TUNNEL_PROBE_FAILED','WEBHOOK_API_PERMISSION_REQUIRED','WEBHOOK_LIST_PREFLIGHT_FAILED','WEBHOOK_CREATE_REJECTED','WEBHOOK_CREATE_CONTRACT_UNKNOWN','WEBHOOK_TEST_REJECTED','PROVIDER_DELIVERY_TIMEOUT','PROVIDER_OBSERVATION_COUNT','PROVIDER_DELIVERY_BINDING_NOT_PROVEN','WEBHOOK_CLEANUP_REQUIRED','PROVIDER_JSON_REQUIRED','PROVIDER_RESPONSE_LIMIT']);console.error('E3I_FAIL '+(allowed.has(e?.message)?e.message:'NETWORK_OR_CONTRACT_FAILURE'));process.exitCode=1;});
