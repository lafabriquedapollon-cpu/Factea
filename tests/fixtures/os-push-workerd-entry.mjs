// Test-only entry. Never use as a deployed Worker.
import {DurableObject} from 'cloudflare:workers';
import worker,{createPilotHandler,sendApple} from '../../backend/push/worker.mjs';
export default worker;
export class FacteaPushLab extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);const offset=Number(env.LAB_CLOCK_OFFSET||0);
  this.handler=createPilotHandler(ctx,env,()=>Date.now()+offset,{
   wallTime:ms=>ms-offset,
   onSendError:async e=>{await ctx.storage.put('labSendError',String(e));}
  });
 }
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/__lab/transport'&&req.method==='POST'){
   try{return Response.json({status:await sendApple(this.env,'https://web.push.apple.com/FACTEA_LAB_ONLY')})}
   catch(e){return Response.json({error:String(e)},{status:500})}
  }
  if(path==='/__lab'){
   const s=await this.ctx.storage.get('pilot');
   return Response.json({sql:this.ctx.storage.sql.exec('SELECT 1 AS ready').one().ready,exists:!!s,active:!!s?.endpoint,revision:s?.plan.revision??0,claimed:s?.plan.claimedDay??null,alarm:await this.ctx.storage.getAlarm(),alarmEntered:await this.ctx.storage.get('labAlarmEntered')??0,alarmFinished:await this.ctx.storage.get('labAlarmFinished')??0,sendError:await this.ctx.storage.get('labSendError')??null});
  }
  return this.handler.fetch(req);
 }
 async alarm(){
  await this.ctx.storage.put('labAlarmEntered',(await this.ctx.storage.get('labAlarmEntered')??0)+1);
  await this.handler.alarm();
  await this.ctx.storage.put('labAlarmFinished',(await this.ctx.storage.get('labAlarmFinished')??0)+1);
 }
}
