import {parseBusinessConfiguration,parseConfigurationLibrary,type BusinessConfiguration,type ExtensionModule,type FieldType} from './osBusinessConfiguration.ts';
import {resolveOsObject,reminderDueDate,type OsObject} from './osContext.ts';
import type {Activity} from './businessProfile.ts';
import type {ReminderTarget} from './osReminderRegistry.ts';
export type CustomValue=string|boolean;
export type CustomEvent=Readonly<{kind:'INSTALL';configuration:BusinessConfiguration;at:string}>|Readonly<{kind:'VALUE';configurationId:string;fieldId:string;target:ReminderTarget;value:CustomValue|null;at:string}>;
export type CustomRegistry=Readonly<{version:1;revision:number;events:readonly CustomEvent[]}>;
export type CustomCommand={kind:'INSTALL';configuration:BusinessConfiguration}|{kind:'VALUE';configurationId:string;fieldId:string;target:ReminderTarget;value:CustomValue|null};
export const MAX_CUSTOM_EVENTS=10000;
const bad=():never=>{throw Error('Configuration ou valeur personnalisée invalide, conflit ou limite atteinte.');};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,k:string)=>Object.keys(x).sort().join(',')===k;
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const identity=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=200&&x===x.trim()&&!/[\u0000-\u001f\u007f]/u.test(x);
const key=(t:ReminderTarget)=>JSON.stringify([t.kind,t.id]);
const moduleOf=(t:ReminderTarget):ExtensionModule=>t.kind==='CONTACT'?'contacts':'projects';
const valueKey=(t:ReminderTarget,c:string,f:string)=>JSON.stringify([t.kind,t.id,t.createdAt,c,f]);
function parseTarget(x:unknown):ReminderTarget{
 if(!obj(x)||!exact(x,'createdAt,id,kind')||(x.kind!=='CONTACT'&&x.kind!=='PROJECT')||!identity(x.id)||!stamp(x.createdAt))return bad();
 return {kind:x.kind,id:x.id,createdAt:x.createdAt};
}
export function isCustomValue(type:FieldType,v:unknown):v is CustomValue{
 if(type==='BOOLEAN')return typeof v==='boolean';
 if(typeof v!=='string')return false;
 if(type==='TEXT')return v.length>0&&v.length<=500&&v.trim()===v&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);
 // Canonical decimal string, not binary floating point or a financial amount.
 if(type==='NUMBER')return /^-?(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{0,5}[1-9])?$/.test(v)&&v!=='-0';
 if(type==='DATE'){try{return reminderDueDate(v,{kind:'DATE',date:v})===v}catch{return false}}
 return false;
}
export const emptyCustomRegistry=():CustomRegistry=>({version:1,revision:0,events:[]});
type ValueEvent=Extract<CustomEvent,{kind:'VALUE'}>;
function replay(raw:unknown){
 if(!obj(raw)||!exact(raw,'events,revision,version')||raw.version!==1||!Array.isArray(raw.events)||raw.events.length>MAX_CUSTOM_EVENTS||raw.revision!==raw.events.length)return bad();
 const configs=new Map<string,{configuration:BusinessConfiguration;at:string}>(),values=new Map<string,ValueEvent>(),events:CustomEvent[]=[];
 for(const e of raw.events){
  if(!obj(e)||!stamp(e.at))return bad();
  if(e.kind==='INSTALL'){
   if(!exact(e,'at,configuration,kind'))return bad();
   const c=parseBusinessConfiguration(e.configuration);
   if(!c||configs.has(c.id)||!parseConfigurationLibrary([...Array.from(configs.values(),v=>v.configuration),c]))return bad();
   configs.set(c.id,{configuration:c,at:e.at});events.push({kind:'INSTALL',configuration:c,at:e.at});
  }else if(e.kind==='VALUE'){
   if(!exact(e,'at,configurationId,fieldId,kind,target,value')||typeof e.configurationId!=='string'||typeof e.fieldId!=='string')return bad();
   const t=parseTarget(e.target),c=configs.get(e.configurationId),f=c?.configuration.modules.find(m=>m.module===moduleOf(t))?.fields.find(f=>f.id===e.fieldId);
   if(!c||!f||e.at<c.at||e.at<t.createdAt||(e.value!==null&&!isCustomValue(f.type,e.value)))return bad();
   const k=valueKey(t,e.configurationId,e.fieldId),prior=values.get(k);
   if(prior&&e.at<prior.at||e.value===null&&(!prior||prior.value===null)||prior&&prior.value===e.value)return bad();
   const event:ValueEvent={kind:'VALUE',configurationId:e.configurationId,fieldId:e.fieldId,target:t,value:e.value,at:e.at};
   values.set(k,event);events.push(event);
  }else return bad();
 }
 return {registry:{version:1,revision:events.length,events} as CustomRegistry,configs,values};
}
export const parseCustomRegistry=(raw:unknown)=>replay(raw).registry;
/** Pure command gate. Caller must validate source snapshot and perform raw CAS in a future DB transaction. */
export function applyCustomCommand(raw:unknown,expected:number,command:CustomCommand,activity:Activity|null,projectsEnabled:boolean,objects:ReadonlyMap<string,OsObject>,identities:ReadonlyMap<string,string>,at:string):CustomRegistry{
 const {registry,configs}=replay(raw);
 if(expected!==registry.revision||!stamp(at)||!obj(command))return bad();
 if(command.kind==='INSTALL'){
  const c=parseBusinessConfiguration(command.configuration);if(!exact(command,'configuration,kind')||!c||c.activity!==activity)return bad();
  return parseCustomRegistry({version:1,revision:expected+1,events:[...registry.events,{kind:'INSTALL',configuration:c,at}]});
 }
 if(command.kind!=='VALUE'||!exact(command,'configurationId,fieldId,kind,target,value'))return bad();
 const t=parseTarget(command.target),object=resolveOsObject(objects,t),c=configs.get(command.configurationId);
 if(!object||object.archived||identities.get(key(t))!==t.createdAt||!c||c.configuration.activity!==activity||(t.kind==='PROJECT'&&projectsEnabled!==true))return bad();
 return parseCustomRegistry({version:1,revision:expected+1,events:[...registry.events,{...command,target:t,at}]});
}
/** Historical configurations stay immutable. Reused/deleted identity never inherits prior values. */
export function customValuesFor(raw:unknown,target:ReminderTarget,identities:ReadonlyMap<string,string>):readonly ValueEvent[]{
 const {values}=replay(raw),t=parseTarget(target);if(identities.get(key(t))!==t.createdAt)return [];
 return [...values.values()].filter(v=>v.value!==null&&key(v.target)===key(t)&&v.target.createdAt===t.createdAt);
}
export function admitCustomRestore(current:unknown,incoming:unknown):CustomRegistry{
 const a=parseCustomRegistry(current),b=parseCustomRegistry(incoming);
 if(b.revision<a.revision||a.events.some((event,i)=>JSON.stringify(event)!==JSON.stringify(b.events[i])))return bad();
 return b;
}
