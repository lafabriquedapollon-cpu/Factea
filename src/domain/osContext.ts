import type {Client,CommercialDocument} from './types.ts';
import {parseProjectState} from './projects.ts';

/** OS-04A: read-only links, scoped to one validated repository snapshot. */
export type OsObjectRef=Readonly<{kind:'CONTACT'|'PROJECT'|'DOCUMENT';id:string}>;
export type OsObject=Readonly<{ref:OsObjectRef;label:string;contactId:string;projectId:string|null;archived:boolean}>;
type Sources=Readonly<{clients:readonly Pick<Client,'id'|'name'|'company'>[];documents:readonly Pick<CommercialDocument,'id'|'clientId'|'number'|'type'|'status'>[];projects:unknown}>;
const validId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&v===v.trim();
const key=(ref:OsObjectRef)=>JSON.stringify([ref.kind,ref.id]);
const index=<T extends {id:string}>(rows:readonly T[])=>{
 const result=new Map<string,T>();
 for(const row of rows){if(!validId(row.id)||result.has(row.id))throw Error('Identifiant transversal ambigu ou invalide.');result.set(row.id,row);}
 return result;
};
export function buildOsObjectIndex(sources:Sources):ReadonlyMap<string,OsObject>{
 const clients=index(sources.clients),documents=index(sources.documents);
 const projects=parseProjectState(sources.projects,{clients:sources.clients,documents:sources.documents});
 const links=new Map(projects.links.map(l=>[l.documentId,l.projectId]));
 const result=new Map<string,OsObject>();
 const add=(object:OsObject)=>result.set(key(object.ref),object);
 for(const c of clients.values())add({ref:{kind:'CONTACT',id:c.id},label:c.company.trim()||c.name.trim(),contactId:c.id,projectId:null,archived:false});
 for(const p of projects.projects)add({ref:{kind:'PROJECT',id:p.id},label:p.title,contactId:p.clientId,projectId:p.id,archived:p.status==='ARCHIVED'});
 for(const d of documents.values()){
  // An unlinked legacy document is not assigned by name or guessed.
  if(!clients.has(d.clientId))continue;
  add({ref:{kind:'DOCUMENT',id:d.id},label:d.number||d.type,contactId:d.clientId,projectId:links.get(d.id)??null,archived:d.status==='CANCELLED'});
 }
 return result;
}
export function resolveOsObject(objects:ReadonlyMap<string,OsObject>,ref:OsObjectRef):OsObject|null{
 if(!ref||!['CONTACT','PROJECT','DOCUMENT'].includes(ref.kind)||!validId(ref.id))return null;
 return objects.get(key(ref))??null;
}
export function relatedOsObjects(objects:ReadonlyMap<string,OsObject>,ref:OsObjectRef):OsObject[]{
 const anchor=resolveOsObject(objects,ref);if(!anchor)return [];
 return [...objects.values()].filter(x=>key(x.ref)!==key(anchor.ref)&&(anchor.ref.kind==='CONTACT'?x.contactId===anchor.contactId:anchor.ref.kind==='PROJECT'?x.projectId===anchor.ref.id:x.ref.kind==='CONTACT'&&x.ref.id===anchor.contactId||anchor.projectId!==null&&x.ref.kind==='PROJECT'&&x.ref.id===anchor.projectId));
}
export type ReminderDelay=Readonly<{kind:'WEEK'|'MONTHS_1'|'MONTHS_3'|'MONTHS_6'|'MONTHS_12'|'MONTHS_24'}>|Readonly<{kind:'DATE';date:string}>;
const civil=(date:string)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<'1900-01-01'||date>'9999-12-31')throw Error('Date civile invalide.');
 const value=new Date(date+'T00:00:00.000Z');
 if(!Number.isFinite(value.getTime())||value.toISOString().slice(0,10)!==date)throw Error('Date civile invalide.');
 return value;
};
export function reminderDueDate(today:string,delay:ReminderDelay):string{
 const start=civil(today);let result:string;
 switch(delay.kind){
  case 'DATE':civil(delay.date);result=delay.date;break;
  case 'WEEK':start.setUTCDate(start.getUTCDate()+7);result=start.toISOString().slice(0,10);break;
  case 'MONTHS_1':case 'MONTHS_3':case 'MONTHS_6':case 'MONTHS_12':case 'MONTHS_24':{
   const offset=Number(delay.kind.slice(7)),total=start.getUTCFullYear()*12+start.getUTCMonth()+offset,year=Math.floor(total/12),month=total%12,day=start.getUTCDate();
   if(year>9999)throw Error('Échéance hors limites.');
   const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
   result=new Date(Date.UTC(year,month,Math.min(day,last))).toISOString().slice(0,10);break;
  }
  default:throw Error('Délai invalide.');
 }
 civil(result);if(result<today)throw Error('Échéance antérieure à aujourd’hui.');return result;
}
export type ReminderDraft=Readonly<{target:OsObjectRef;dueDate:string;reason:string}>;
export function prepareContextReminder(objects:ReadonlyMap<string,OsObject>,target:OsObjectRef,today:string,delay:ReminderDelay,reason=''):ReminderDraft{
 const object=resolveOsObject(objects,target);
 if(!object||object.archived||object.ref.kind==='DOCUMENT')throw Error('Contact ou dossier actif introuvable.');
 if(typeof reason!=='string'||reason.trim().length>500)throw Error('Motif invalide.');
 return {target:{...object.ref},dueDate:reminderDueDate(today,delay),reason:reason.trim()};
}
