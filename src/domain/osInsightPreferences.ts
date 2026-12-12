import {defaultInsightRules,parseInsightRules,projectIntelligence,type InsightRules,type InsightResult} from './osIntelligence.ts';
import type {AgendaSnapshot} from './osAgenda.ts';
export type InsightPreferences=Readonly<{version:1;revision:number;rules:InsightRules}>;
export type PreferenceRead={status:'READY';value:InsightPreferences}|{status:'INVALID'|'UNAVAILABLE'};
export type PreferenceWrite=PreferenceRead|{status:'CONFLICT'|'INVALID_RULES'|'LOCK_UNAVAILABLE'|'WRITE_FAILED'};
export type PreferenceStorage=Pick<Storage,'getItem'|'setItem'>;
// The reviewed storage transaction is synchronous while the browser acquires the lock asynchronously.
export type PreferenceLock=<T>(key:string,task:()=>T)=>Promise<T>;
const defaults=():InsightPreferences=>({version:1,revision:0,rules:defaultInsightRules()});
const same=(a:InsightPreferences,b:InsightPreferences)=>JSON.stringify(a)===JSON.stringify(b);
export function insightPreferencesKey(name:string){
 if(typeof name!=='string'||!name.trim()||name!==name.trim()||name.length>200)throw Error('Périmètre de préférences invalide.');
 return 'factea-os05-rules-v1:'+encodeURIComponent(name);
}
export function parseInsightPreferences(raw:unknown):InsightPreferences|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).sort().join(',')!=='revision,rules,version'||x.version!==1||typeof x.revision!=='number'||!Number.isSafeInteger(x.revision)||x.revision<0)return null;
 const rules=parseInsightRules(x.rules);return rules?{version:1,revision:x.revision,rules}:null;
}
/** Preferences only; never financial settings, permissions, source data or V16 backup content. */
export function readInsightPreferences(storage:PreferenceStorage,name:string):PreferenceRead{
 let raw:string|null;
 try{raw=storage.getItem(insightPreferencesKey(name))}catch{return{status:'UNAVAILABLE'}}
 if(raw===null)return{status:'READY',value:defaults()};
 if(typeof raw!=='string'||raw.length>1024)return{status:'INVALID'};
 try{const value=parseInsightPreferences(JSON.parse(raw));return value?{status:'READY',value}:{status:'INVALID'}}catch{return{status:'INVALID'}}
}
function write(storage:PreferenceStorage,name:string,value:InsightPreferences):PreferenceWrite{
 try{storage.setItem(insightPreferencesKey(name),JSON.stringify(value));const actual=readInsightPreferences(storage,name);return actual.status==='READY'&&same(actual.value,value)?actual:{status:'WRITE_FAILED'}}catch{return{status:'WRITE_FAILED'}}
}
/** Reviewed compare-and-set under one origin-wide lock. No unlocked fallback. */
export async function saveInsightPreferences(storage:PreferenceStorage,name:string,lock:PreferenceLock|undefined,reviewed:unknown,next:unknown):Promise<PreferenceWrite>{
 const prior=parseInsightPreferences(reviewed),rules=parseInsightRules(next);
 if(!prior||!rules)return{status:'INVALID_RULES'};
 if(!lock)return{status:'LOCK_UNAVAILABLE'};
 try{return await lock(insightPreferencesKey(name),()=>{
  const current=readInsightPreferences(storage,name);if(current.status!=='READY')return current;
  if(!same(current.value,prior))return{status:'CONFLICT'};
  if(JSON.stringify(current.value.rules)===JSON.stringify(rules))return current;
  if(current.value.revision===Number.MAX_SAFE_INTEGER)return{status:'WRITE_FAILED'};
  return write(storage,name,{version:1,revision:current.value.revision+1,rules});
 })}catch{return{status:'WRITE_FAILED'}}
}
/** Only an explicitly confirmed repair can replace corrupt preferences; never overwrite a now-valid record. */
export async function repairInsightPreferences(storage:PreferenceStorage,name:string,lock:PreferenceLock|undefined,confirmed:boolean):Promise<PreferenceWrite>{
 if(confirmed!==true)return{status:'CONFLICT'};
 if(!lock)return{status:'LOCK_UNAVAILABLE'};
 try{return await lock(insightPreferencesKey(name),()=>{
  const current=readInsightPreferences(storage,name);if(current.status==='UNAVAILABLE')return current;
  if(current.status!=='INVALID')return{status:'CONFLICT'};
  // Avoid reuse of the implicit default revision when repairing.
  return write(storage,name,{...defaults(),revision:1});
 })}catch{return{status:'WRITE_FAILED'}}
}
export type LocalIntelligence<T extends AgendaSnapshot=AgendaSnapshot>={status:'READY';preferences:InsightPreferences;result:Extract<InsightResult,{status:'READY'}>;agenda:T}|{status:'UNAVAILABLE';reason:'PREFERENCES'|'STORAGE'|'SOURCE'|'STALE_PREFERENCES'};
/** One coherent source snapshot. Recheck preferences after the async business read. */
export async function readLocalIntelligence<T extends AgendaSnapshot>(storage:PreferenceStorage,name:string,readAgenda:()=>Promise<T>):Promise<LocalIntelligence<T>>{
 const first=readInsightPreferences(storage,name);
 if(first.status!=='READY')return{status:'UNAVAILABLE',reason:first.status==='INVALID'?'PREFERENCES':'STORAGE'};
 let agenda:T;
 try{agenda=await readAgenda()}catch{return{status:'UNAVAILABLE',reason:'SOURCE'}}
 const last=readInsightPreferences(storage,name);
 if(last.status!=='READY'||!same(first.value,last.value))return{status:'UNAVAILABLE',reason:'STALE_PREFERENCES'};
 try{const result=projectIntelligence(agenda,last.value.rules);return result.status==='READY'?{status:'READY',preferences:last.value,result,agenda}:{status:'UNAVAILABLE',reason:'SOURCE'}}catch{return{status:'UNAVAILABLE',reason:'SOURCE'}}
}
