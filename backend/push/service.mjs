import {emptyPushPlan,replacePushPlan,claimPushDay,parsePushSchedule} from '../../src/domain/osPushSchedule.ts';
export const ORIGIN='https://facture-pwa.vercel.app';
const LEASE=400*86400000, MAX_BODY=128*1024;
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Casablanca',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const enc=new TextEncoder();
export const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const validToken=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x)&&b64(Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0)))===x;
export async function digestToken(token){if(!validToken(token))throw Error('INVALID_TOKEN');return b64(await crypto.subtle.digest('SHA-256',enc.encode(token)))}
function same(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==43||b.length!==43)return false;let n=0;for(let i=0;i<43;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
export function appleEndpoint(raw){
 if(typeof raw!=='string'||raw.length>2048||!/^https:\/\//.test(raw)||/[\s\\]/.test(raw))throw Error('INVALID_ENDPOINT');
 const u=new URL(raw);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.search||!/^([a-z0-9-]+\.)+push\.apple\.com$/.test(u.hostname)||u.pathname.length<2||u.href!==raw)throw Error('INVALID_ENDPOINT');
 return u;
}
function civilAt(ms){const p=Object.fromEntries(fmt.formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute}}
export function morning(day){
 // 09:00 is unambiguous across Casablanca DST shifts. Binary search over integer minutes.
 const utc=Date.parse(day+'T09:00:00Z');let lo=Math.floor(utc/60000)-1440,hi=lo+2880;
 const key=day+' 09:00';
 while(lo<hi){const mid=Math.floor((lo+hi)/2),p=civilAt(mid*60000);if(p.day+' '+p.time<key)lo=mid+1;else hi=mid}
 const out=lo*60000,p=civilAt(out);if(p.day!==day||p.time!=='09:00')throw Error('INVALID_DATE');return out;
}
export const initial=()=>({plan:emptyPushPlan(),owner:null,endpoint:null,generation:0,expiresAt:0,lastWrite:0});
function clear(s){return {...s,endpoint:null,expiresAt:0,plan:replacePushPlan(s.plan,s.plan.revision,null)}}
function expire(s,now){return s.endpoint&&now>=s.expiresAt?clear(s):s}
export function nextAlarm(s,now){
 if(!s.endpoint)return null;
 const today=civilAt(now).day;
 const day=s.plan.schedule?.days.find(d=>d>=today&&(!s.plan.claimedDay||d>s.plan.claimedDay));
 if(!day)return s.expiresAt;
 return Math.min(s.expiresAt,Math.max(now+1,morning(day)));
}
function exact(x,keys){return x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys}
async function boundedJson(req){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)throw Error('BAD_BODY');
 const reader=req.body.getReader();let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();throw Error('BAD_BODY')}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
const response=(status,data)=>new Response(data===null?null:JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':ORIGIN,'Vary':'Origin','X-Content-Type-Options':'nosniff'}});
const error=(status)=>response(status,{error:status===409?'CONFLICT':status===429?'RATE_LIMIT':status===401?'UNAUTHORIZED':'INVALID_REQUEST'});
const summary=s=>({revision:s.plan.revision,active:!!s.endpoint,expiresAt:s.expiresAt,days:s.plan.schedule?.days??[]});
/** store.atomic(fn) serializes state+alarm in one durable transaction. fn synchronous; no remote IO. */
export function service({store,send,inviteHash,clock=Date.now}){
 async function fetch(req){
  if(req.headers.get('Origin')!==ORIGIN)return error(403);
  const u=new URL(req.url);if(u.pathname!=='/v1/pilot'||u.search)return error(404);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Max-Age':'600','Vary':'Origin','Cache-Control':'no-store'}});
  if(!['GET','POST','PUT','PATCH','DELETE'].includes(req.method))return error(405);
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if(!validToken(token))return error(401);
  const owner=await digestToken(token);let body=null,inv=null,endpoint=null,schedule=null;
  try{
   if(req.method==='POST'){
    body=await boundedJson(req);
    if(!exact(body,'endpoint,invite,schedule')||!validToken(body.invite)||!inviteHash)return error(401);
    inv=await digestToken(body.invite);if(!same(inv,inviteHash)||same(owner,inv))return error(401);
    endpoint=appleEndpoint(body.endpoint).href;schedule=parsePushSchedule(body.schedule);
   }else if(req.method==='PATCH'){
    body=await boundedJson(req);if(!exact(body,'endpoint,expected,schedule')||!Number.isSafeInteger(body.expected)||body.expected<0)return error(400);
    endpoint=appleEndpoint(body.endpoint).href;schedule=parsePushSchedule(body.schedule);
   }else if(req.method==='PUT'){
    body=await boundedJson(req);if(!exact(body,'expected,schedule')||!Number.isSafeInteger(body.expected)||body.expected<0)return error(400);
    schedule=parsePushSchedule(body.schedule);
   }else if(req.method==='DELETE'){
    body=await boundedJson(req);if(!exact(body,'expected')||!Number.isSafeInteger(body.expected)||body.expected<0)return error(400);
   }
  }catch{return error(400)}
  const now=clock();
  const result=await store.atomic(old=>{
   let s=expire(old??initial(),now);
   const finish=(status,data)=>({state:s,alarm:nextAlarm(s,now),result:{status,data}});
   if(req.method==='POST'){
    if(s.owner)return finish(409,null); // invitation consumed; no anonymous enrollment or takeover
    s={...s,owner,endpoint,generation:1,expiresAt:now+LEASE,lastWrite:now,plan:replacePushPlan(s.plan,0,schedule)};
    return finish(201,summary(s));
   }
   if(!same(s.owner,owner))return finish(401,null);
   if(req.method==='GET')return finish(200,summary(s));
   if(s.plan.revision!==body.expected)return finish(409,null);
   if(req.method==='DELETE'){if(s.endpoint)s=clear(s);return finish(200,summary(s))}
   if(req.method==='PATCH'){
    if(s.endpoint)return finish(409,null); // active subscriptions must be explicitly revoked first
    s={...s,endpoint,generation:(s.generation??0)+1,expiresAt:now+LEASE,lastWrite:now,plan:replacePushPlan(s.plan,body.expected,schedule)};
    return finish(200,summary(s));
   }
   if(!s.endpoint)return finish(409,null);
   if(now-s.lastWrite<1000)return finish(429,null);
   s={...s,lastWrite:now,expiresAt:now+LEASE,plan:replacePushPlan(s.plan,body.expected,schedule)};
   return finish(200,summary(s));
  });
  return result.data===null?error(result.status):response(result.status,result.data);
 }
 async function alarm(){
  const now=clock();
  const attempt=await store.atomic(old=>{
   let s=expire(old??initial(),now);
   const c=claimPushDay(s.plan,s.plan.revision,new Date(now));s={...s,plan:c.state};
   return {state:s,alarm:nextAlarm(s,now),result:c.send&&s.endpoint?{endpoint:s.endpoint,generation:s.generation}:null};
  });
  if(!attempt)return;
  // Do not retry an ambiguous send. Revoke/replace after claim cannot unsend a provider request.
  let status;try{status=await send(attempt.endpoint)}catch{return}
  if(status===404||status===410){
   await store.atomic(old=>{let s=old??initial();if(s.endpoint===attempt.endpoint&&s.generation===attempt.generation)s=clear(s);return {state:s,alarm:nextAlarm(s,clock()),result:null}});
  }
 }
 return {fetch,alarm};
}
