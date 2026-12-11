import type {AgendaSnapshot} from './osAgenda.ts';
/** OS-04H: privacy-minimal projection. No network, storage or permission side effects. */
export type PushSchedule = Readonly<{version:1;timezone:'Africa/Casablanca';localTime:'09:00';days:readonly string[]}>;
export const MAX_PUSH_DAYS=10000;
const fail=():never=>{throw Error('Programme de notifications invalide.');};
function civil(v:unknown):v is string{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'1900-01-01'||v>'9999-12-31')return false;
 const d=new Date(v+'T00:00:00.000Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
}
export function parsePushSchedule(raw:unknown):PushSchedule{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail();
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).sort().join(',')!=='days,localTime,timezone,version'||x.version!==1||x.timezone!=='Africa/Casablanca'||x.localTime!=='09:00'||!Array.isArray(x.days)||x.days.length>MAX_PUSH_DAYS)return fail();
 const days:string[]=[];
 for(const d of x.days){if(!civil(d)||(days.length>0&&d<=days[days.length-1]))return fail();days.push(d)}
 return {version:1,timezone:'Africa/Casablanca',localTime:'09:00',days};
}
/** Only explicit open, active reminders; overdue stays local. Never include business IDs, names, invoices or reasons. */
export function projectPushSchedule(snapshot:AgendaSnapshot,consented:boolean):PushSchedule|null{
 if(consented!==true)return null;
 if(!civil(snapshot.today)||!Array.isArray(snapshot.items))return fail();
 const days=new Set<string>();
 for(const row of snapshot.items){
  if(row.kind!=='REMINDER'||row.status!=='OPEN'||row.availability!=='ACTIVE')continue;
  if(!civil(row.dueDate))return fail();
  if(row.dueDate>=snapshot.today)days.add(row.dueDate);
  if(days.size>MAX_PUSH_DAYS)return fail();
 }
 return parsePushSchedule({version:1,timezone:'Africa/Casablanca',localTime:'09:00',days:[...days].sort()});
}
export type PushPlanState=Readonly<{revision:number;schedule:PushSchedule|null;claimedDay:string|null}>;
export const emptyPushPlan=():PushPlanState=>({revision:0,schedule:null,claimedDay:null});
/** Server-side CAS model only. Revisions are independent of restored business DB revisions. Revocation keeps the daily dedup marker. */
export function replacePushPlan(state:PushPlanState,expected:number,raw:unknown):PushPlanState{
 if(!Number.isSafeInteger(state.revision)||state.revision<0||state.revision===Number.MAX_SAFE_INTEGER||state.revision!==expected)return fail();
 return {revision:state.revision+1,schedule:raw===null?null:parsePushSchedule(raw),claimedDay:state.claimedDay};
}
/** Server clock only; atomically persist before send. At-most-once attempt, no retry on ambiguous outcome. */
export function claimPushDay(state:PushPlanState,expected:number,now:Date):{state:PushPlanState;send:boolean}{
 if(!Number.isSafeInteger(state.revision)||state.revision<0||state.revision===Number.MAX_SAFE_INTEGER||state.revision!==expected||!Number.isFinite(now.getTime()))return fail();
 if(!state.schedule)return {state,send:false};
 const schedule=parsePushSchedule(state.schedule);
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:schedule.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const get=(k:string)=>parts.find(p=>p.type===k)?.value??'';
 const day=get('year')+'-'+get('month')+'-'+get('day'),time=get('hour')+':'+get('minute');
 if(!civil(day)||!/^\d{2}:\d{2}$/.test(time))return fail();
 if(time<schedule.localTime||!schedule.days.includes(day)||(state.claimedDay!==null&&state.claimedDay>=day))return {state,send:false};
 return {state:{...state,revision:state.revision+1,claimedDay:day},send:true};
}
