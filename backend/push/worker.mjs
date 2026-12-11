import {DurableObject} from 'cloudflare:workers';
import {service,ORIGIN,initial} from './service.mjs';
import {createAppleSender} from './transport.mjs';
// Source candidate only: no deploy configuration, actual runtime qualification pending.
// Single explicitly invited pilot; no public anonymous enrollment.
export default {async fetch(req,env){
 if(req.headers.get('Origin')!==ORIGIN||new URL(req.url).pathname!=='/v1/pilot')return new Response(null,{status:403});
 return env.FACTEA_PUSH_PILOT.getByName('single-owner-v1').fetch(req);
}};
export class FacteaPushPilot extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);
  const storage=ctx.storage;
  const store={atomic:fn=>storage.transaction(async tx=>{
   const old=await tx.get('pilot')??initial();
   const next=fn(old);
   await tx.put('pilot',next.state);
   if(next.alarm===null)await tx.deleteAlarm();else await tx.setAlarm(next.alarm);
   return next.result;
  })};
  this.handler=service({store,inviteHash:env.PUSH_INVITE_HASH,send:async endpoint=>{
   const sender=await createAppleSender({privateJwk:JSON.parse(env.VAPID_PRIVATE_JWK),publicKey:env.VAPID_PUBLIC_KEY,subject:env.VAPID_SUBJECT});
   return sender(endpoint);
  }});
 }
 fetch(req){return this.handler.fetch(req)}
 alarm(){return this.handler.alarm()}
}
