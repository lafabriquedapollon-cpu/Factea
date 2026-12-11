import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {b64,digestToken,morning,ORIGIN} from '../backend/push/service.mjs';
const pkg=process.env.OS_PUSH_MF_PACKAGE;
if(!pkg)throw Error('Explicit isolated Miniflare package required');
const require=createRequire(pkg);
const {Miniflare}=require('miniflare');
assert.equal(JSON.parse(await readFile(require.resolve('miniflare/package.json'),'utf8')).version,'4.20260730.0');
const dir=await mkdtemp(join(tmpdir(),'factea-push-workerd-'));
const invite=b64(crypto.getRandomValues(new Uint8Array(32))),owner=b64(crypto.getRandomValues(new Uint8Array(32)));
const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',keys.privateKey),pub=b64(await crypto.subtle.exportKey('raw',keys.publicKey));
const endpoint='https://web.push.apple.com/FACTEA_LAB_ONLY';
const dayAt=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Casablanca',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const plan=days=>({version:1,timezone:'Africa/Casablanca',localTime:'09:00',days});
const artifact=await build({entryPoints:['tests/fixtures/os-push-workerd-entry.mjs'],bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const script=artifact.outputFiles[0].text;
let mf=null,sends=0,sendError=null,notify=()=>{},phase='init',providerStatus=201;
const bindings={PUSH_INVITE_HASH:await digestToken(invite),VAPID_PRIVATE_JWK:JSON.stringify(jwk),VAPID_PUBLIC_KEY:pub,VAPID_SUBJECT:'mailto:lab@example.invalid'};
const checks=[];
async function start(label,offset=0){
 if(mf)await mf.dispose();
 mf=new Miniflare({name:'factea-push-lab',host:'127.0.0.1',port:0,cf:false,modules:true,script,compatibilityDate:'2026-07-30',durableObjects:{FACTEA_PUSH_PILOT:{className:'FacteaPushLab',useSQLite:true}},durableObjectsPersist:join(dir,label),bindings:{...bindings,LAB_CLOCK_OFFSET:String(offset)},ratelimits:{PUSH_RATE_LIMIT:{namespace_id:'91234567',simple:{limit:50,period:60}}},outboundService:async request=>{
  // No network passthrough, not even for unexpected URLs.
  sends++;
  try{
   assert.equal(request.url,endpoint);assert.equal(request.method,'POST');assert.equal(request.headers.get('ttl'),'0');assert.equal((await request.arrayBuffer()).byteLength,0);
   const m=request.headers.get('authorization')?.match(/^vapid t=(.+), k=(.+)$/);assert.ok(m);assert.equal(m[2],pub);
   const [a,b,c]=m[1].split('.');assert.equal(JSON.parse(Buffer.from(b,'base64url')).aud,'https://web.push.apple.com');
   assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys.publicKey,Buffer.from(c,'base64url'),new TextEncoder().encode(a+'.'+b)));
  }catch(e){sendError=e}
  notify();return new Response(null,{status:sendError?500:providerStatus,headers:providerStatus===307?{Location:'https://evil.invalid/redirect'}:{}});
 }});
 await mf.ready;
}
const req=(method,body,token=owner,origin=ORIGIN,ip='192.0.2.10')=>mf.dispatchFetch('http://localhost/v1/pilot',{method,headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json','CF-Connecting-IP':ip},body:body===undefined?undefined:JSON.stringify(body)});
async function labFetch(path,init){const ns=await mf.getDurableObjectNamespace('FACTEA_PUSH_PILOT');return ns.getByName('single-owner-v1').fetch('http://localhost'+path,init)}
async function inspect(){
 const r=await labFetch('/__lab');
 assert.equal(r.status,200);const v=await r.json();assert.equal(v.sql,1);return v;
}
async function status(r,expected){assert.equal(r.status,expected,await r.text());}
try{
 phase='origin/auth/persistence';await start('persist');
 const tomorrow=dayAt(Date.now()+86400000),after=dayAt(Date.now()+2*86400000),third=dayAt(Date.now()+3*86400000);
 await status(await req('GET',undefined,'invalid'),401);
 await status(await req('GET',undefined,owner,'https://evil.invalid'),403);
 await status(await req('GET'),401);assert.equal((await inspect()).exists,false);
 await status(await mf.dispatchFetch('http://localhost/__lab',{headers:{Origin:ORIGIN}}),403);
 await status(await req('OPTIONS'),204);
 checks.push('origin-auth-no-unauthorized-persistence');console.log('OS04H_PHASE '+checks.at(-1));
 await status(await req('POST',{invite,endpoint,schedule:plan([tomorrow])}),201);
 const before=await inspect();assert.equal(before.active,true);assert.equal(before.revision,1);assert.equal(before.alarm,morning(tomorrow));
 await start('persist');assert.deepEqual(await inspect(),before);
 const r=await req('GET');assert.equal(r.status,200);assert.deepEqual((await r.json()).days,[tomorrow]);checks.push('sqlite-restart-alarm-persisted');console.log('OS04H_PHASE '+checks.at(-1));
 // Wait for the deliberate one-second write limiter by using a bounded test timer.
 await new Promise(r=>setTimeout(r,1100));
 const pair=await Promise.all([req('PUT',{expected:1,schedule:plan([after])}),req('PUT',{expected:1,schedule:plan([third])})]);assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);const winner=pair[0].status===200?after:third;await Promise.all(pair.map(r=>r.text()));
 assert.equal((await inspect()).alarm,morning(winner));
 await status(await req('DELETE',{expected:1}),409);
 await status(await req('DELETE',{expected:2}),200);
 const revoked=await inspect();assert.equal(revoked.active,false);assert.equal(revoked.alarm,null);assert.equal(revoked.revision,3);
 await start('persist');assert.deepEqual(await inspect(),revoked);await status(await req('POST',{invite,endpoint,schedule:plan([tomorrow])}),409);
 checks.push('concurrent-cas-revoke-restart-tombstone');console.log('OS04H_PHASE '+checks.at(-1));
 // Prove the exact production sender inside workerd independently from alarms.
 phase='workerd-transport';await start('transport');
 const direct=await labFetch('/__lab/transport',{method:'POST'});const directBody=await direct.json();
 assert.equal(direct.status,200,JSON.stringify(directBody));assert.equal(directBody.status,201);
 if(sendError)throw sendError;assert.equal(sends,1);
 checks.push('workerd-vapid-transport-intercepted');console.log('OS04H_PHASE '+checks.at(-1));
 phase='workerd-redirect-refusal';providerStatus=307;
 const redirect=await labFetch('/__lab/transport',{method:'POST'});assert.equal(redirect.status,500);
 assert.equal((await redirect.json()).error,'Error: PUSH_REDIRECT_REFUSED');
 if(sendError)throw sendError;assert.equal(sends,2);providerStatus=201;
 checks.push('workerd-redirect-refused-no-follow');console.log('OS04H_PHASE '+checks.at(-1));
 // Separate isolated database and explicit translation between logical and wall clocks.
 // Set a real future wall-clock alarm; no past-due alarm trick and no manual alarm invocation.
 phase='native-alarm';const day=dayAt(Date.now()-86400000);
 const target=Date.now()+6000,offset=morning(day)-target;
 await start('alarm',offset);
 let timer;const notified=new Promise((resolve,reject)=>{notify=resolve;timer=setTimeout(()=>reject(Error('Native alarm did not reach intercepted transport')),20000)});
 try{
  await status(await req('POST',{invite,endpoint,schedule:plan([day])}),201);
  const scheduled=await inspect();console.log('OS04H_ALARM_SCHEDULE '+JSON.stringify({target,actual:scheduled.alarm,now:Date.now()}));
  assert.equal(scheduled.alarm,target);assert.ok(target>Date.now(),'Test setup exhausted the native alarm lead time');
  await notified;
 }catch(e){console.log('OS04H_ALARM_DIAG '+JSON.stringify(await inspect()));throw e}finally{clearTimeout(timer)}
 if(sendError)throw sendError;
 // Outbound callback fires before alarm finishes; await an authenticated lab-only
 // storage read, which may interleave during I/O. Assert eventual completion with
 // bounded short test observation, not a production retry.
 let claimed;
 for(let i=0;i<20;i++){claimed=await inspect();if(claimed.alarmFinished===1)break;await new Promise(r=>setTimeout(r,50))}
 assert.equal(claimed.alarmEntered,1);assert.equal(claimed.alarmFinished,1);assert.equal(claimed.sendError,null);
 assert.equal(claimed.claimed,day);assert.equal(claimed.revision,2);assert.equal(sends,3);assert.ok(claimed.alarm>Date.now());
 await start('alarm',offset);assert.deepEqual(await inspect(),claimed);assert.equal(sends,3);
 checks.push('native-alarm-real-vapid-no-replay-after-restart');
 console.log('OS04H_WORKERD '+JSON.stringify({status:'PASS',checks,sends,external:0,miniflare:'4.20260730.0',sqlite:true}));
}catch(e){console.log('OS04H_FAILURE '+JSON.stringify({phase,checks,sends}));throw e}finally{if(mf)await mf.dispose();await rm(dir,{recursive:true,force:true})}
