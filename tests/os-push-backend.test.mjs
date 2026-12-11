import test from 'node:test';import assert from 'node:assert/strict';
import {service,appleEndpoint,digestToken,b64,initial,morning,ORIGIN} from '../backend/push/service.mjs';
import {createAppleSender} from '../backend/push/transport.mjs';
const token=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const endpoint='https://web.push.apple.com/TEST_SYNTHETIC_ONLY';
const plan=days=>({version:1,timezone:'Africa/Casablanca',localTime:'09:00',days});
const mk=async(send=async()=>201)=>{
 let state=initial(),alarm=null,now=Date.parse('2026-12-11T07:00:00Z'),tail=Promise.resolve();
 const store={atomic(fn){const p=tail.then(()=>{const x=fn(structuredClone(state));state=structuredClone(x.state);alarm=x.alarm;return x.result});tail=p.catch(()=>{});return p}};
 const invite=token(),owner=token();
 const svc=service({store,send,inviteHash:await digestToken(invite),clock:()=>now});
 const req=(method,body,auth=owner,origin=ORIGIN)=>svc.fetch(new Request('https://lab.invalid/v1/pilot',{method,headers:{Origin:origin,Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}));
 const enroll=(days=['2026-12-11','2026-12-12'])=>req('POST',{invite,endpoint,schedule:plan(days)});
 return {svc,req,enroll,owner,invite,setNow:s=>now=Date.parse(s),state:()=>state,alarm:()=>alarm};
};
test('Apple-only SSRF guard rejects credentials, IP, suffix tricks, non-HTTPS, ports, queries, fragments',()=>{
 assert.equal(appleEndpoint(endpoint).href,endpoint);
 for(const x of ['http://web.push.apple.com/x','https://127.0.0.1/x','https://web.push.apple.com.evil.test/x','https://evil.test@web.push.apple.com/x','https://web.push.apple.com:444/x','https://web.push.apple.com/x?q=1','https://web.push.apple.com/x#x','https://web.push.apple.com:443/x','https://web.push.apple.com./x','https://web.push.apple.com/'])assert.throws(()=>appleEndpoint(x));
});
test('one-time invite, independent owner auth, exact origin, no secret in status',async()=>{
 const h=await mk();
 assert.equal((await h.req('POST',{invite:token(),endpoint,schedule:plan([])})).status,401);
 assert.equal((await h.req('GET',undefined,token())).status,401);
 assert.equal((await h.req('GET',undefined,h.owner,'https://evil.test')).status,403);
 const r=await h.enroll();assert.equal(r.status,201);const body=await r.text();assert.ok(!body.includes(endpoint)&&!body.includes(h.owner)&&!body.includes(h.invite));
 assert.equal((await h.enroll()).status,409);
 assert.equal((await h.req('GET',undefined,token())).status,401);
 assert.equal(h.alarm(),Date.parse('2026-12-11T08:00:00Z'));
});
test('replace, stale and concurrent CAS, rate limit, revoke cancels alarm and scrubs endpoint',async()=>{
 const h=await mk();await h.enroll();
 assert.equal((await h.req('PUT',{expected:1,schedule:plan([])})).status,429);
 h.setNow('2026-12-11T07:01:00Z');
 const rs=await Promise.all([h.req('PUT',{expected:1,schedule:plan(['2026-12-12'])}),h.req('PUT',{expected:1,schedule:plan(['2026-12-13'])})]);
 assert.deepEqual(rs.map(x=>x.status).sort(),[200,409]);
 assert.equal((await h.req('DELETE',{expected:1})).status,409);
 assert.equal((await h.req('DELETE',{expected:2})).status,200);
 assert.equal(h.state().endpoint,null);assert.equal(h.alarm(),null);assert.equal(h.state().plan.schedule,null);
 assert.equal((await h.enroll()).status,409);
});
test('atomic claim survives duplicate/concurrent alarm and ambiguous send; next day remains scheduled',async()=>{
 let sends=0;const h=await mk(async()=>{sends++;throw Error('ambiguous')});await h.enroll();
 h.setNow('2026-12-11T08:00:00Z');await Promise.all([h.svc.alarm(),h.svc.alarm()]);assert.equal(sends,1);
 assert.equal(h.alarm(),Date.parse('2026-12-12T08:00:00Z'));
 h.setNow('2026-12-12T08:00:00Z');await h.svc.alarm();assert.equal(sends,2);
});
test('provider 410 clears endpoint; lease expires; no catch-up next day',async()=>{
 const h=await mk(async()=>410);await h.enroll();h.setNow('2026-12-11T08:00:00Z');await h.svc.alarm();assert.equal(h.state().endpoint,null);assert.equal(h.alarm(),null);
 let sent=0;const e=await mk(async()=>{sent++;return 201});await e.enroll(['2026-12-11']);e.setNow('2026-12-12T08:00:00Z');await e.svc.alarm();assert.equal(sent,0);
 const expiry=Date.parse('2026-12-11T07:00:00Z')+400*86400000;
 assert.equal(e.state().expiresAt,expiry);assert.equal(e.alarm(),expiry);
 e.setNow(new Date(expiry-1).toISOString());await e.svc.alarm();
 assert.equal(e.state().endpoint,endpoint);assert.equal(e.alarm(),expiry);assert.equal(sent,0);
 e.setNow(new Date(expiry).toISOString());await e.svc.alarm();
 assert.equal(e.state().endpoint,null);assert.equal(e.state().plan.schedule,null);
 assert.equal(e.alarm(),null);assert.equal(sent,0);
});
test('Casablanca 09:00 DST/Ramadan',()=>{assert.equal(morning('2026-12-11'),Date.parse('2026-12-11T08:00:00Z'));assert.equal(morning('2026-03-01'),Date.parse('2026-03-01T09:00:00Z'))});
test('strict bounded payload; no business fields',async()=>{
 const h=await mk();const r=await h.req('POST',{invite:h.invite,endpoint,schedule:{...plan([]),client:'PRIVATE'}});assert.equal(r.status,400);
 const oversized=await h.req('POST',{invite:h.invite,endpoint,schedule:plan([]),junk:'x'.repeat(140000)});assert.equal(oversized.status,400);assert.equal(h.state().owner,null);
});
test('actual WebCrypto ES256 VAPID signature independently verified; no body, redirect forbidden, TTL zero',async()=>{
 const k=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',k.privateKey),publicKey=b64(await crypto.subtle.exportKey('raw',k.publicKey));
 const now=Date.parse('2026-12-11T08:00:00Z');let n=0;
 const sender=await createAppleSender({privateJwk:jwk,publicKey,subject:'mailto:lab@example.invalid',clock:()=>now,fetcher:async(url,opt)=>{
  n++;assert.equal(url,endpoint);assert.equal(opt.redirect,'manual');assert.equal(opt.headers.TTL,'0');assert.equal(opt.body.length,0);
  const match=opt.headers.Authorization.match(/^vapid t=(.+), k=(.+)$/);assert.equal(match[2],publicKey);
  const [a,b,c]=match[1].split('.');const decode=x=>Buffer.from(x,'base64url');
  assert.deepEqual(JSON.parse(decode(a)),{typ:'JWT',alg:'ES256'});assert.deepEqual(JSON.parse(decode(b)),{aud:'https://web.push.apple.com',exp:Math.floor(now/1000)+3600,sub:'mailto:lab@example.invalid'});
  assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},k.publicKey,decode(c),new TextEncoder().encode(a+'.'+b)),true);
  return new Response(null,{status:201});
 }});
 assert.equal(await sender(endpoint),201);await assert.rejects(()=>sender('https://evil.test/x'));assert.equal(n,1);
 await assert.rejects(()=>createAppleSender({privateJwk:jwk,publicKey:'wrong',subject:'mailto:lab@example.invalid'}));
});

test('redirect responses fail closed without following Location or leaking VAPID',async()=>{
 const k=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const privateJwk=await crypto.subtle.exportKey('jwk',k.privateKey),publicKey=b64(await crypto.subtle.exportKey('raw',k.publicKey));
 for(const status of [301,302,303,304,307,308]){
  let calls=0;
  const sender=await createAppleSender({privateJwk,publicKey,subject:'mailto:lab@example.invalid',fetcher:async(url,opt)=>{
   calls++;assert.equal(url,endpoint);assert.equal(opt.redirect,'manual');
   return new Response(null,{status,headers:{Location:'https://evil.invalid/redirect'}});
  }});
  await assert.rejects(()=>sender(endpoint),/PUSH_REDIRECT_REFUSED/);assert.equal(calls,1);
 }
});

test('reactivate only revoked subscription with same owner and fresh CAS; no same-day duplicate',async()=>{
 let sends=0;const h=await mk(async()=>{sends++;return 201});await h.enroll();
 h.setNow('2026-12-11T08:00:00Z');await h.svc.alarm();assert.equal(sends,1);
 const patch={expected:2,endpoint,schedule:plan(['2026-12-11','2026-12-12'])};
 assert.equal((await h.req('PATCH',patch)).status,409);
 assert.equal((await h.req('DELETE',{expected:2})).status,200);
 assert.equal((await h.req('PATCH',{...patch,expected:3},token())).status,401);
 assert.equal((await h.req('PATCH',patch)).status,409);
 assert.equal((await h.req('PATCH',{...patch,expected:3})).status,200);
 assert.equal(h.state().generation,2);assert.equal(h.state().plan.claimedDay,'2026-12-11');
 await h.svc.alarm();assert.equal(sends,1);
 h.setNow('2026-12-12T08:00:00Z');await h.svc.alarm();assert.equal(sends,2);
});
test('delayed provider 410 from prior subscription generation cannot revoke reactivated endpoint',async()=>{
 let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 const h=await mk(async()=>{entered();return gate});await h.enroll();
 h.setNow('2026-12-11T08:00:00Z');const alarm=h.svc.alarm();await started;
 assert.equal((await h.req('DELETE',{expected:2})).status,200);
 assert.equal((await h.req('PATCH',{expected:3,endpoint,schedule:plan(['2026-12-12'])})).status,200);
 release(410);await alarm;
 assert.equal(h.state().endpoint,endpoint);assert.equal(h.state().generation,2);assert.equal(h.state().plan.revision,4);
});
