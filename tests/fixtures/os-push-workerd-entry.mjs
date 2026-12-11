// Test-only entry. Never use as a deployed Worker.
import {DurableObject} from 'cloudflare:workers';
import worker,{createPilotHandler} from '../../backend/push/worker.mjs';
export default worker;
export class FacteaPushLab extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.handler=createPilotHandler(ctx,env,()=>Date.now()+Number(env.LAB_CLOCK_OFFSET||0))}
 async fetch(req){
  if(new URL(req.url).pathname==='/__lab'){
   const s=await this.ctx.storage.get('pilot');
   return Response.json({sql:this.ctx.storage.sql.exec('SELECT 1 AS ready').one().ready,exists:!!s,active:!!s?.endpoint,revision:s?.plan.revision??0,claimed:s?.plan.claimedDay??null,alarm:await this.ctx.storage.getAlarm()});
  }
  return this.handler.fetch(req);
 }
 alarm(){return this.handler.alarm()}
}
