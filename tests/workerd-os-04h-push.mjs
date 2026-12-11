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
let mf=null,sends=0,sendError=null,notify=()=>{};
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
  notify();return new Response(null,{status:sendError?500:201});
 }});
 await mf.ready;
}
const req=(method,body,token=owner,origin=ORIGIN,ip='192.0.2.10')=>mf.dispatchFetch('http://localhost/v1/pilot',{method,headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json','CF-Connecting-IP':ip},body:body===undefined?undefined:JSON.stringify(body)});
async function inspect(){
 const ns=await mf.getDurableObjectNamespace('FACTEA_PUSH_PILOT');
 const r=await ns.getByName('single-owner-v1').fetch('http://localhost/__lab');
 assert.equal(r.status,200);const v=await r.json();assert.equal(v.sql,1);return v;
}
async function status(r,expected){assert.equal(r.status,expected,await r.text());}
try{
 await start('persist');
 const tomorrow=dayAt(Date.now()+86400000),after=dayAt(Date.now()+2*86400000),third=dayAt(Date.now()+3*86400000);
 await status(await req('GET',undefined,'invalid'),401);
 await status(await req('GET',undefined,owner,'https://evil.invalid'),403);
 await status(await req('GET'),401);assert.equal((await inspect()).exists,false);
 await status(await mf.dispatchFetch('http://localhost/__lab',{headers:{Origin:ORIGIN}}),403);
 await status(await req('OPTIONS'),204);
 checks.push('origin-auth-no-unauthorized-persistence');
 await status(await req('POST',{invite,endpoint,schedule:plan([tomorrow])}),201);
 const before=await inspect();assert.equal(before.active,true);assert.equal(before.revision,1);assert.equal(before.alarm,morning(tomorrow));
 await start('persist');assert.deepEqual(await inspect(),before);
 const r=await req('GET');assert.equal(r.status,200);assert.deepEqual((await r.json()).days,[tomorrow]);checks.push('sqlite-restart-alarm-persisted');
 // Wait for the deliberate one-second write limiter by using a bounded test timer.
 await new Promise(r=>setTimeout(r,1100));
 const pair=await Promise.all([req('PUT',{expected:1,schedule:plan([after])}),req('PUT',{expected:1,schedule:plan([third])})]);assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);const winner=pair[0].status===200?after:third;await Promise.all(pair.map(r=>r.text()));
 assert.equal((await inspect()).alarm,morning(winner));
 await status(await req('DELETE',{expected:1}),409);
 await status(await req('DELETE',{expected:2}),200);
 const revoked=await inspect();assert.equal(revoked.active,false);assert.equal(revoked.alarm,null);assert.equal(revoked.revision,3);
 await start('persist');assert.deepEqual(await inspect(),revoked);await status(await req('POST',{invite,endpoint,schedule:plan([tomorrow])}),409);
 checks.push('concurrent-cas-revoke-restart-tombstone');
 // Separate isolated DB. Shift only lab clock to yesterday at 09:01; the due alarm
 // is in the runtime's past and fires natively without an arbitrary day-long wait.
 const yesterday=dayAt(Date.now()-86400000),offset=morning(yesterday)+60000-Date.now();
 await start('alarm',offset);
 let timer;const notified=new Promise((resolve,reject)=>{notify=resolve;timer=setTimeout(()=>reject(Error('Native alarm did not reach intercepted transport')),15000)});
 try{await status(await req('POST',{invite,endpoint,schedule:plan([yesterday])}),201);await notified}finally{clearTimeout(timer)}
 if(sendError)throw sendError;
 const claimed=await inspect();assert.equal(claimed.claimed,yesterday);assert.equal(claimed.revision,2);assert.equal(sends,1);assert.ok(claimed.alarm>Date.now());
 await start('alarm',offset);assert.deepEqual(await inspect(),claimed);assert.equal(sends,1);checks.push('native-alarm-real-vapid-no-replay-after-restart');
 console.log('OS04H_WORKERD '+JSON.stringify({status:'PASS',checks,sends,external:0,miniflare:'4.20260730.0',sqlite:true}));
}finally{if(mf)await mf.dispose();await rm(dir,{recursive:true,force:true})}
