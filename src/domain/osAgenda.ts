import {buildOsObjectIndex,resolveOsObject,reminderDueDate} from './osContext.ts';
import {reminderRows,type ReminderTarget,type ReminderRow} from './osReminderRegistry.ts';
import {classifyDue,treasurySummary,type DueBucket} from './treasury.ts';
import {storedModuleSettings} from './modules.ts';
import type {Client,CommercialDocument} from './types.ts';
import type {ProjectRegistry} from '../data/projectRegistry.ts';
export type AgendaReminder=ReminderRow&{kind:'REMINDER';label:string;availability:'ACTIVE'|'ARCHIVED'|'ORPHAN'|'DISABLED';bucket:DueBucket|null;};
export type AgendaInvoice={kind:'INVOICE';id:string;number:string;label:string;dueDate:string;bucket:DueBucket;remainingCents:number};
export type AgendaItem=AgendaReminder|AgendaInvoice;
export type AgendaSnapshot={today:string;revision:number;items:AgendaItem[];finance:'READY'|'DISABLED'|'INVALID';urgent:number;openReminders:number};
const priority=(b:DueBucket|null)=>['OVERDUE','TODAY','NEXT_7','NEXT_30','LATER','UNDATED','INVALID_DUE',null].indexOf(b);
export function projectOsAgenda(input:{clients:readonly Client[];documents:readonly CommercialDocument[];projects?:ProjectRegistry;modules?:unknown;reminders:unknown;revision:number},today:string):AgendaSnapshot{
 reminderDueDate(today,{kind:'DATE',date:today});
 const projects=input.projects?.state??{version:1,revision:0,projects:[],links:[]},objects=buildOsObjectIndex({clients:input.clients,documents:input.documents,projects});
 const identities=new Map<string,string>([...input.clients.map(c=>[JSON.stringify(['CONTACT',c.id]),c.createdAt] as const),...projects.projects.map(p=>[JSON.stringify(['PROJECT',p.id]),p.createdAt] as const)]);
 const reminders:AgendaReminder[]=reminderRows(input.reminders,identities).map(r=>{
  const object=resolveOsObject(objects,r.target),availability=r.orphaned||!object?'ORPHAN':r.target.kind==='PROJECT'&&!input.projects?.enabled?'DISABLED':object.archived?'ARCHIVED':'ACTIVE';
  return {...r,kind:'REMINDER',label:availability==='ORPHAN'?'Fiche indisponible':availability==='DISABLED'?'Module dossiers désactivé':object?.label||'Fiche sans nom',availability,bucket:r.status==='OPEN'?classifyDue({date:r.dueDate,dueDate:r.dueDate},today).bucket:null};
 });
 const enabled=storedModuleSettings(input.modules).enabled.finance,fin=enabled?treasurySummary(input.documents,today):null;
 const finance=!enabled?'DISABLED':fin?.finance?'READY':'INVALID';
 const invoices:AgendaInvoice[]=fin?.finance?fin.rows.map(r=>({kind:'INVOICE',id:r.document.id,number:r.document.number,label:r.document.client||'Client non renseigné',dueDate:r.document.dueDate,bucket:r.bucket,remainingCents:r.remainingCents})):[];
 const items:AgendaItem[]=[...reminders,...invoices];items.sort((a,b)=>priority(a.bucket)-priority(b.bucket)||a.dueDate.localeCompare(b.dueDate)||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
 return {today,revision:input.revision,items,finance,urgent:items.filter(r=>r.bucket==='OVERDUE'||r.bucket==='TODAY').length,openReminders:reminders.filter(r=>r.status==='OPEN').length};
}
export const canOpenAgendaTarget=(r:AgendaReminder):r is AgendaReminder&{target:ReminderTarget}=>r.availability==='ACTIVE'||r.availability==='ARCHIVED';
