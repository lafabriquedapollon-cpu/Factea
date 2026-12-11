import {prepareContextReminder,resolveOsObject,reminderDueDate,type OsObject,type OsObjectRef,type ReminderDelay} from './osContext.ts';
export type ReminderTarget=Readonly<{kind:'CONTACT'|'PROJECT';id:string;createdAt:string}>;
export type ReminderRepeat='NONE'|'WEEK'|'MONTHS_1'|'MONTHS_3'|'MONTHS_6'|'MONTHS_12'|'MONTHS_24';
export const REMINDER_REPEATS:readonly ReminderRepeat[]=['NONE','WEEK','MONTHS_1','MONTHS_3','MONTHS_6','MONTHS_12','MONTHS_24'];
export const isReminderRepeat=(v:unknown):v is ReminderRepeat=>typeof v==='string'&&REMINDER_REPEATS.includes(v as ReminderRepeat);
export function nextReminderOccurrence(today:string,repeat:ReminderRepeat){if(!isReminderRepeat(repeat)||repeat==='NONE')throw Error('Récurrence invalide');return reminderDueDate(today,{kind:repeat})}
export type ReminderEvent=Readonly<{kind:'CREATE';id:string;target:ReminderTarget;dueDate:string;reason:string;at:string}>|Readonly<{kind:'RESCHEDULE';id:string;dueDate:string;at:string}>|Readonly<{kind:'DONE'|'CANCEL';id:string;at:string}>|Readonly<{kind:'EDIT';id:string;reason:string;repeat:ReminderRepeat;at:string}>|Readonly<{kind:'REPEAT';id:string;completedOn:string;dueDate:string;at:string}>;
export type ReminderRegistry=Readonly<{version:1;revision:number;events:readonly ReminderEvent[]}>;
export type ReminderRow=Readonly<{id:string;target:ReminderTarget;dueDate:string;reason:string;status:'OPEN'|'DONE'|'CANCELLED';createdAt:string;updatedAt:string;repeat?:ReminderRepeat;completedOccurrences?:number;lastCompletedOn?:string}>;
type Identities=ReadonlyMap<string,string>;
const bad=():never=>{throw Error('Registre rappels invalide ou conflit.');};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,k:string)=>Object.keys(x).sort().join(',')===k;
const id=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=200&&x===x.trim();
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const date=(x:unknown):x is string=>{if(typeof x!=='string')return false;try{return reminderDueDate(x,{kind:'DATE',date:x})===x}catch{return false}};
const targetKey=(t:OsObjectRef)=>JSON.stringify([t.kind,t.id]);
const target=(x:unknown):ReminderTarget=>{
 if(!obj(x)||!exact(x,'createdAt,id,kind')||(x.kind!=='CONTACT'&&x.kind!=='PROJECT')||!id(x.id)||!stamp(x.createdAt))return bad();
 return {kind:x.kind,id:x.id,createdAt:x.createdAt};
};
export const emptyReminderRegistry=():ReminderRegistry=>({version:1,revision:0,events:[]});
function replay(raw:unknown):{registry:ReminderRegistry;rows:Map<string,ReminderRow>}{
 if(!obj(raw)||!exact(raw,'events,revision,version')||raw.version!==1||!Array.isArray(raw.events)||raw.events.length>10000||raw.revision!==raw.events.length)return bad();
 const rows=new Map<string,ReminderRow>(),events:ReminderEvent[]=[];
 for(const e of raw.events){
  if(!obj(e)||!id(e.id)||!stamp(e.at))return bad();
  const prior=rows.get(e.id);
  if(e.kind==='CREATE'){
   if(prior||!exact(e,'at,dueDate,id,kind,reason,target')||!date(e.dueDate)||typeof e.reason!=='string'||e.reason.length>500||e.reason!==e.reason.trim())return bad();
   const t=target(e.target);if(t.createdAt>e.at)return bad();
   events.push({kind:'CREATE',id:e.id,target:t,dueDate:e.dueDate,reason:e.reason,at:e.at});
   rows.set(e.id,{id:e.id,target:t,dueDate:e.dueDate,reason:e.reason,status:'OPEN',createdAt:e.at,updatedAt:e.at});
  }else{
   if(!prior||prior.status!=='OPEN'||e.at<prior.updatedAt)return bad();
   if(e.kind==='RESCHEDULE'&&exact(e,'at,dueDate,id,kind')&&date(e.dueDate)){
    events.push({kind:e.kind,id:e.id,dueDate:e.dueDate,at:e.at});rows.set(e.id,{...prior,dueDate:e.dueDate,updatedAt:e.at});
   }else if(e.kind==='EDIT'&&exact(e,'at,id,kind,reason,repeat')&&typeof e.reason==='string'&&e.reason.length<=500&&e.reason===e.reason.trim()&&isReminderRepeat(e.repeat)){
    events.push({kind:'EDIT',id:e.id,reason:e.reason,repeat:e.repeat,at:e.at});rows.set(e.id,{...prior,reason:e.reason,repeat:e.repeat,updatedAt:e.at});
   }else if(e.kind==='REPEAT'&&exact(e,'at,completedOn,dueDate,id,kind')&&date(e.completedOn)&&date(e.dueDate)&&prior.repeat&&prior.repeat!=='NONE'&&(!prior.lastCompletedOn||e.completedOn>prior.lastCompletedOn)&&e.dueDate===nextReminderOccurrence(e.completedOn,prior.repeat)){
    events.push({kind:'REPEAT',id:e.id,completedOn:e.completedOn,dueDate:e.dueDate,at:e.at});rows.set(e.id,{...prior,dueDate:e.dueDate,completedOccurrences:(prior.completedOccurrences??0)+1,lastCompletedOn:e.completedOn,updatedAt:e.at});
   }else if((e.kind==='DONE'||e.kind==='CANCEL')&&exact(e,'at,id,kind')){
    events.push({kind:e.kind,id:e.id,at:e.at});rows.set(e.id,{...prior,status:e.kind==='DONE'?'DONE':'CANCELLED',updatedAt:e.at});
   }else return bad();
  }
 }
 return {registry:{version:1,revision:events.length,events},rows};
}
export const parseReminderRegistry=(raw:unknown)=>replay(raw).registry;
export function reminderRows(raw:unknown,identities:Identities){
 return [...replay(raw).rows.values()].map(r=>({...r,orphaned:identities.get(targetKey(r.target))!==r.target.createdAt}));
}
export type ReminderCommand={kind:'CREATE';id:string;target:OsObjectRef;delay:ReminderDelay;reason:string}|{kind:'RESCHEDULE';id:string;delay:ReminderDelay}|{kind:'DONE'|'CANCEL'|'REPEAT';id:string}|{kind:'EDIT';id:string;reason:string;repeat:ReminderRepeat};
export function applyReminderCommand(raw:unknown,expected:number,command:ReminderCommand,objects:ReadonlyMap<string,OsObject>,identities:Identities,today:string,now:string):ReminderRegistry{
 const {registry,rows}=replay(raw);if(expected!==registry.revision||!stamp(now)||!date(today)||!obj(command)||!id(command.id))return bad();
 let event:ReminderEvent;
 if(command.kind==='CREATE'){
  if(!exact(command,'delay,id,kind,reason,target')||rows.has(command.id))return bad();
  const draft=prepareContextReminder(objects,command.target,today,command.delay,command.reason);
  const t=target({...draft.target,createdAt:identities.get(targetKey(draft.target))});
  event={kind:'CREATE',id:command.id,target:t,dueDate:draft.dueDate,reason:draft.reason,at:now};
 }else{
  const prior=rows.get(command.id);if(!prior||prior.status!=='OPEN')return bad();
  if(command.kind==='RESCHEDULE'){
   const object=resolveOsObject(objects,prior.target);
   if(!exact(command,'delay,id,kind')||!object||object.archived||identities.get(targetKey(prior.target))!==prior.target.createdAt)return bad();
   event={kind:'RESCHEDULE',id:command.id,dueDate:reminderDueDate(today,command.delay),at:now};
  }else if(command.kind==='EDIT'||command.kind==='REPEAT'){
   const object=resolveOsObject(objects,prior.target);
   if(!object||object.archived||identities.get(targetKey(prior.target))!==prior.target.createdAt)return bad();
   if(command.kind==='EDIT'){
    if(!exact(command,'id,kind,reason,repeat')||typeof command.reason!=='string'||command.reason.trim().length>500||!isReminderRepeat(command.repeat))return bad();
    event={kind:'EDIT',id:command.id,reason:command.reason.trim(),repeat:command.repeat,at:now};
   }else{
    if(!exact(command,'id,kind')||!prior.repeat||prior.repeat==='NONE'||prior.lastCompletedOn&&today<=prior.lastCompletedOn)return bad();
    event={kind:'REPEAT',id:command.id,completedOn:today,dueDate:nextReminderOccurrence(today,prior.repeat),at:now};
   }
  }else if((command.kind==='DONE'||command.kind==='CANCEL')&&exact(command,'id,kind'))event={kind:command.kind,id:command.id,at:now};
  else return bad();
 }
 return parseReminderRegistry({version:1,revision:registry.revision+1,events:[...registry.events,event]});
}
/** Restore can only extend the current event history; older or conflicting copies cannot erase it. */
export function admitReminderRestore(current:unknown,incoming:unknown):ReminderRegistry{
 const a=parseReminderRegistry(current),b=parseReminderRegistry(incoming);
 if(b.revision<a.revision||a.events.some((event,i)=>JSON.stringify(event)!==JSON.stringify(b.events[i])))return bad();
 return b;
}

export function scopedReminderRows(raw:unknown,scope:ReminderTarget){
 const s=target(scope);
 return [...replay(raw).rows.values()].filter(r=>targetKey(r.target)===targetKey(s)&&r.target.createdAt===s.createdAt);
}
export function assertReminderScope(raw:unknown,scope:ReminderTarget,command:ReminderCommand,identities:Identities){
 const s=target(scope);
 if(identities.get(targetKey(s))!==s.createdAt)return bad();
 if(command.kind==='CREATE'){
  if(targetKey(command.target)!==targetKey(s))return bad();
 }else if(!scopedReminderRows(raw,s).some(r=>r.id===command.id))return bad();
}
