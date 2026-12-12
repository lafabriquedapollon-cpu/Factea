import {readOsAgendaLab,readOsBusinessAgendaLab} from './archiveRepository.ts';
import {osCompiledTarget} from './osQualificationScope.ts';
import {localDate} from '../domain/documents.ts';
import {readLocalIntelligence,readInsightPreferences,saveInsightPreferences,repairInsightPreferences,type LocalIntelligence,type PreferenceRead,type PreferenceWrite,type PreferenceLock} from '../domain/osInsightPreferences.ts';
const lockPort=():PreferenceLock|undefined=>typeof navigator!=='undefined'&&navigator.locks?((key,task)=>navigator.locks.request(key,()=>task())):undefined;
const allowed=(name:string)=>osCompiledTarget(name);
export function loadOsInsightPreferences(name:string):PreferenceRead{
 if(!allowed(name))return{status:'UNAVAILABLE'};
 try{return readInsightPreferences(window.localStorage,name)}catch{return{status:'UNAVAILABLE'}}
}
export async function updateOsInsightPreferences(name:string,reviewed:unknown,next:unknown):Promise<PreferenceWrite>{
 if(!allowed(name))return{status:'UNAVAILABLE'};
 try{return await saveInsightPreferences(window.localStorage,name,lockPort(),reviewed,next)}catch{return{status:'UNAVAILABLE'}}
}
export async function resetCorruptOsInsightPreferences(name:string,confirmed:boolean):Promise<PreferenceWrite>{
 if(!allowed(name))return{status:'UNAVAILABLE'};
 try{return await repairInsightPreferences(window.localStorage,name,lockPort(),confirmed)}catch{return{status:'UNAVAILABLE'}}
}
export async function readOsIntelligence(name:string,today=localDate()):Promise<LocalIntelligence>{
 if(!allowed(name))return{status:'UNAVAILABLE',reason:'SOURCE'};
 try{return await readLocalIntelligence(window.localStorage,name,()=>readOsAgendaLab(name,today))}catch{return{status:'UNAVAILABLE',reason:'STORAGE'}}
}

import type {BusinessAgenda,SummaryPeriod} from '../domain/osBusinessSummary.ts';
export async function readOsBusinessIntelligence(name:string,period:SummaryPeriod,today=localDate()):Promise<LocalIntelligence<BusinessAgenda>>{
 if(!allowed(name))return{status:'UNAVAILABLE',reason:'SOURCE'};
 try{return await readLocalIntelligence(window.localStorage,name,()=>readOsBusinessAgendaLab(name,today,period))}catch{return{status:'UNAVAILABLE',reason:'STORAGE'}}
}
