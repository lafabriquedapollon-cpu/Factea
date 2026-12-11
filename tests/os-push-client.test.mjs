import test from 'node:test';import assert from 'node:assert/strict';
import {createPushCapability,isPushCapability,pushPilotOrigin,readPushCredential,writePushCredential,createPushPilotApi,parsePushStatus,PUSH_LOCAL_KEY} from '../src/domain/osPushClient.ts';
const origin='https://factea-test.example.workers.dev',endpoint='https://web.push.apple.com/LAB_ONLY';
const p=days=>({version:1,timezone:'Africa/Casablanca',localTime:'09:00',days});
const st=(patch={})=>({revision:1,active:true,expiresAt:2000000000000,days:['2026-12-11'],...patch});
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
test('capability is random canonical, stored separate from business data with explicit durable OFF intent',()=>{
 const token=createPushCapability(),s=mem();assert.ok(isPushCapability(token));assert.notEqual(token,createPushCapability());assert.equal(readPushCredential(s,origin),null);
 writePushCredential(s,{version:1,origin,token,intent:'ON',invite:'not stored',client:'not stored'});
 writePushCredential(s,{version:1,origin,token,intent:'OFF'});
 assert.deepEqual(readPushCredential(s,origin),{version:1,origin,token,intent:'OFF'});
 assert.throws(()=>readPushCredential(s,'https://other.example.workers.dev'));
 assert.ok(!s.getItem(PUSH_LOCAL_KEY).includes('not stored'));assert.throws(()=>writePushCredential(s,{version:1,origin,token:'bad',intent:'ON'}));
});
test('origin pin rejects URLs, foreign hosts, credentials and HTTP',()=>{
 assert.equal(pushPilotOrigin(origin),origin);
 for(const x of [origin+'/',origin+'/v1/pilot',origin+'?x=1','http://factea-test.example.workers.dev','https://evil.invalid','https://factea-test.example.workers.dev.evil.invalid','https://x@factea-test.example.workers.dev','https://factea-test.example.workers.dev:444'])assert.equal(pushPilotOrigin(x),null);
});
test('strict response schema rejects additional fields, malformed days and inactive schedules',()=>{
 assert.deepEqual(parsePushStatus(st()),st());
 for(const x of [null,{...st(),secret:'x'},st({revision:-1}),st({days:['2026-02-30']}),st({active:false}),st({expiresAt:0}),st({days:['2026-12-11','2026-12-11']})])assert.throws(()=>parsePushStatus(x));
});
test('exact endpoint, bounded wire shape, no cookies, no referrer, no redirects; unchanged schedule no write',async()=>{
 const token=createPushCapability(),invite=createPushCapability(),calls=[];
 const api=createPushPilotApi(origin,token,async(url,opt)=>{assert.equal(url,origin+'/v1/pilot');assert.equal(opt.headers.Authorization,'Bearer '+token);assert.equal(opt.redirect,'error');assert.equal(opt.credentials,'omit');assert.equal(opt.referrerPolicy,'no-referrer');calls.push({method:opt.method,body:opt.body?JSON.parse(opt.body):null});return Response.json(st())});
 await api.status();await api.enroll(invite,endpoint,p(['2026-12-11']));
 await api.sync(st(),p(['2026-12-11']),Date.parse('2026-12-11'));assert.equal(calls.length,2);
 await api.sync(st(),p(['2026-12-12']),Date.parse('2026-12-11'));
 await api.revoke(st());await api.reactivate(st({active:false,expiresAt:0,days:[],revision:2}),endpoint,p([]));
 assert.deepEqual(calls,[{method:'GET',body:null},{method:'POST',body:{invite,endpoint,schedule:p(['2026-12-11'])}},{method:'PUT',body:{expected:1,schedule:p(['2026-12-12'])}},{method:'DELETE',body:{expected:1}},{method:'PATCH',body:{expected:2,endpoint,schedule:p([])}}]);
 assert.throws(()=>api.enroll(token,endpoint,p([])));assert.throws(()=>api.enroll(invite,'https://evil.invalid/x',p([])));assert.throws(()=>api.reactivate(st(),endpoint,p([])));
});
test('no blind retry, conflict and offline outcomes remain explicit; inactive is not auto-reactivated',async()=>{
 const token=createPushCapability();let calls=0;
 const api=createPushPilotApi(origin,token,async()=>{calls++;return new Response(null,{status:409})});
 await assert.rejects(()=>api.sync(st(),p([])),{code:'CONFLICT'});assert.equal(calls,1);
 assert.throws(()=>api.sync(st({active:false,expiresAt:0,days:[]}),p([])),{code:'CONFLICT'});
 const offline=createPushPilotApi(origin,token,async()=>{throw Error('network')});
 await assert.rejects(()=>offline.status(),{code:'UNAVAILABLE'});
 const huge=createPushPilotApi(origin,token,async()=>new Response('x'.repeat(140000)));
 await assert.rejects(()=>huge.status(),{code:'INVALID_RESPONSE'});
});
