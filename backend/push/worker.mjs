import {DurableObject} from 'cloudflare:workers';
import {service,ORIGIN,initial} from './service.mjs';
import {createAppleSender} from './transport.mjs';
// Source candidate, disabled until explicit provisioning. One invited pilot only.
const reject=(status)=>new Response(null,{status,headers:{'Access-Control-Allow-Origin':ORIGIN,'Vary':'Origin','Cache-Control':'no-store'}});
export default {async fetch(req,env){
 const u=new URL(req.url);
 if(req.headers.get('Origin')!==ORIGIN||u.pathname!=='/v1/pilot'||u.search)return reject(403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Max-Age':'600','Vary':'Origin','Cache-Control':'no-store'}});
 if(!['GET','POST','PUT','PATCH','DELETE'].includes(req.method))return reject(405);
 if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(req.headers.get('Authorization')??''))return reject(401);
 // Approximate edge limit, not an exact global quota. Missing binding fails closed.
 if(!env.PUSH_RATE_LIMIT)return reject(503);
 const limit=await env.PUSH_RATE_LIMIT.limit({key:'pilot:'+ (req.headers.get('CF-Connecting-IP')??'unknown')});
 if(!limit.success)return reject(429);
 return env.FACTEA_PUSH_PILOT.getByName('single-owner-v1').fetch(req);
}};
/** Clock injection is internal to the separate lab entry only. No production debug routes. */
export function createPilotHandler(ctx,env,clock=Date.now,lab={}){
 const storage=ctx.storage;
 const store={atomic:fn=>storage.transaction(async()=>{
  // SQLite-backed transaction: operate directly on storage, not legacy txn proxy.
  const old=await storage.get('pilot')??initial();
  const next=fn(old);
  // Read-only/unauthorized requests with unchanged state must not persist a tombstone
  // or reset the alarm. Alarm handler produces a new state even for a no-send wakeup.
  if(next.state!==old){
   await storage.put('pilot',next.state);
   if(next.alarm===null)await storage.deleteAlarm();else await storage.setAlarm(lab.wallTime?lab.wallTime(next.alarm):next.alarm);
  }
  return next.result;
 })};
 return service({store,inviteHash:env.PUSH_INVITE_HASH,clock,send:async endpoint=>{
  try{return await sendApple(env,endpoint)}catch(e){if(lab.onSendError)await lab.onSendError(e);throw e}
 }});
}
export async function sendApple(env,endpoint){
 const sender=await createAppleSender({privateJwk:JSON.parse(env.VAPID_PRIVATE_JWK),publicKey:env.VAPID_PUBLIC_KEY,subject:env.VAPID_SUBJECT});
 return sender(endpoint);
}
export class FacteaPushPilot extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.handler=createPilotHandler(ctx,env)}
 fetch(req){return this.handler.fetch(req)}
 alarm(){return this.handler.alarm()}
}
