import {parsePushSchedule,type PushSchedule} from './osPushSchedule.ts';
/** UI-independent pilot client. The origin is a trusted build-time pin, not user input. */
export type PushStatus=Readonly<{revision:number;active:boolean;expiresAt:number;days:readonly string[]}>;
export type PushApiErrorCode='UNAUTHORIZED'|'CONFLICT'|'RATE_LIMIT'|'UNAVAILABLE'|'INVALID_RESPONSE';
export class PushApiError extends Error{
 readonly code:PushApiErrorCode;
 constructor(code:PushApiErrorCode){super(code);this.code=code}
}
export const PUSH_LOCAL_KEY='factea-os04h-pilot-capability-v1';
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
export function createPushCapability():string{
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function isPushCapability(raw:unknown):raw is string{
 if(typeof raw!=='string'||!tokenPattern.test(raw))return false;
 try{const b=atob(raw.replace(/-/g,'+').replace(/_/g,'/')+'=');return b.length===32&&btoa(b).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')===raw}catch{return false}
}
export type PushCredential=Readonly<{version:1;origin:string;token:string;intent:'ON'|'OFF'}>;
export function pushPilotOrigin(raw:unknown):string|null{
 if(typeof raw!=='string')return null;
 try{const u=new URL(raw);return u.protocol==='https:'&&u.origin===raw&&/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname)&&!u.port?raw:null}catch{return null}
}
export function readPushCredential(storage:Pick<Storage,'getItem'>,origin:string):PushCredential|null{
 const raw=storage.getItem(PUSH_LOCAL_KEY);if(raw===null)return null;
 try{
  const x=JSON.parse(raw);
  if(!pushPilotOrigin(origin)||!x||Object.keys(x).sort().join(',')!=='intent,origin,token,version'||x.version!==1||x.origin!==origin||!isPushCapability(x.token)||!['ON','OFF'].includes(x.intent))throw Error();
  return x as PushCredential;
 }catch{throw new PushApiError('INVALID_RESPONSE')}
}
/** Write intent before network. OFF is durable even when revoke cannot reach the server. No invite or business data stored. */
export function writePushCredential(storage:Pick<Storage,'setItem'>,credential:PushCredential):void{
 if(!pushPilotOrigin(credential.origin)||!isPushCapability(credential.token)||credential.version!==1||!['ON','OFF'].includes(credential.intent))throw new PushApiError('INVALID_RESPONSE');
 storage.setItem(PUSH_LOCAL_KEY,JSON.stringify({version:1,origin:credential.origin,token:credential.token,intent:credential.intent}));
}
export function parsePushStatus(raw:unknown):PushStatus{
 try{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error();
  const x=raw as Record<string,unknown>;
  if(Object.keys(x).sort().join(',')!=='active,days,expiresAt,revision'||typeof x.revision!=='number'||!Number.isSafeInteger(x.revision)||x.revision<0||typeof x.active!=='boolean'||typeof x.expiresAt!=='number'||!Number.isSafeInteger(x.expiresAt)||x.expiresAt<0)throw Error();
  const schedule=parsePushSchedule({version:1,timezone:'Africa/Casablanca',localTime:'09:00',days:x.days});
  if(x.active?x.expiresAt===0:x.expiresAt!==0||schedule.days.length!==0)throw Error();
  return {revision:x.revision,active:x.active,expiresAt:x.expiresAt,days:schedule.days};
 }catch{throw new PushApiError('INVALID_RESPONSE')}
}
const apiCode=(status:number):PushApiErrorCode=>status===401?'UNAUTHORIZED':status===409?'CONFLICT':status===429?'RATE_LIMIT':'UNAVAILABLE';
const sameDays=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every((x,i)=>x===b[i]);
export function createPushPilotApi(origin:string,token:string,fetcher:typeof fetch=fetch){
 if(pushPilotOrigin(origin)!==origin||!isPushCapability(token))throw new PushApiError('INVALID_RESPONSE');
 async function call(method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE',body?:unknown):Promise<PushStatus>{
  let r:Response;
  try{r=await fetcher(origin+'/v1/pilot',{method,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})})}catch{throw new PushApiError('UNAVAILABLE')}
  if(!r.ok){try{await r.body?.cancel()}catch{}throw new PushApiError(apiCode(r.status))}
  try{
   if(!r.body)throw Error();
   const reader=r.body.getReader(),chunks:Uint8Array[]=[];let size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>128*1024){await reader.cancel();throw Error()}chunks.push(value)}}finally{reader.releaseLock()}
   const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
   return parsePushStatus(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  }catch{throw new PushApiError('INVALID_RESPONSE')}
 }
 function endpoint(raw:string):string{
  try{const u=new URL(raw);if(u.href!==raw||u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.search||!/^([a-z0-9-]+\.)+push\.apple\.com$/.test(u.hostname)||u.pathname.length<2||raw.length>2048||/[\s\\]/.test(raw))throw Error();return raw}catch{throw new PushApiError('INVALID_RESPONSE')}
 }
 return {
  status:()=>call('GET'),
  enroll:(invite:string,subscriptionEndpoint:string,schedule:PushSchedule)=>{if(!isPushCapability(invite)||invite===token)throw new PushApiError('INVALID_RESPONSE');return call('POST',{invite,endpoint:endpoint(subscriptionEndpoint),schedule:parsePushSchedule(schedule)})},
  reactivate:(remote:PushStatus,subscriptionEndpoint:string,schedule:PushSchedule)=>{const s=parsePushStatus(remote);if(s.active)throw new PushApiError('CONFLICT');return call('PATCH',{expected:s.revision,endpoint:endpoint(subscriptionEndpoint),schedule:parsePushSchedule(schedule)})},
  sync:(remote:PushStatus,schedule:PushSchedule,now=Date.now())=>{
   const s=parsePushStatus(remote),p=parsePushSchedule(schedule);
   if(!s.active)throw new PushApiError('CONFLICT');
   // Renewal when less than 30 days remain; no write for an identical current plan otherwise.
   if(sameDays(s.days,p.days)&&s.expiresAt-now>30*86400000)return Promise.resolve(s);
   return call('PUT',{expected:s.revision,schedule:p});
  },
  revoke:(remote:PushStatus)=>{const s=parsePushStatus(remote);return s.active?call('DELETE',{expected:s.revision}):Promise.resolve(s)}
 };
}
