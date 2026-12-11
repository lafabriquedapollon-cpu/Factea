import {archiveEntries,type PdfArchiveMeta} from '../data/archiveBackup.ts';
import type {UnifiedDocumentBackup} from '../data/documentVersionBackup.ts';
import {parseReminderRegistry,type ReminderTarget} from './osReminderRegistry.ts';
import {buildOsObjectIndex,resolveOsObject} from './osContext.ts';
export type TimelineKind='FICHE'|'DOCUMENT'|'PDF'|'RAPPEL';
export type TimelineRow={id:string;kind:TimelineKind;at:string;title:string;detail:string};
export function projectOsTimeline(base:UnifiedDocumentBackup,reminders:unknown,index:readonly PdfArchiveMeta[],scope:ReminderTarget):TimelineRow[]{
 const b=base.base,projects=b.projects?.state??{version:1,revision:0,projects:[],links:[]},objects=buildOsObjectIndex({clients:b.clients,documents:b.documents,projects});
 const object=resolveOsObject(objects,scope),record=scope.kind==='CONTACT'?b.clients.find(c=>c.id===scope.id):projects.projects.find(p=>p.id===scope.id);
 if(!object||!record||record.createdAt!==scope.createdAt||(scope.kind==='PROJECT'&&b.projects?.enabled!==true))throw Error('Fiche indisponible ou modifiée');
 const rows:TimelineRow[]=[];
 const add=(id:string,kind:TimelineKind,at:string,title:string,detail:string)=>{if(!at)return;if(!Number.isFinite(Date.parse(at)))throw Error('Date historique invalide');rows.push({id,kind,at,title,detail})};
 add('scope-created','FICHE',record.createdAt,scope.kind==='CONTACT'?'Contact créé':'Dossier créé',object.label);
 if(record.updatedAt!==record.createdAt)add('scope-updated','FICHE',record.updatedAt,'Dernière modification enregistrée',object.label);
 const ids=new Set(b.documents.filter(d=>scope.kind==='CONTACT'?d.clientId===scope.id:projects.links.some(l=>l.projectId===scope.id&&l.documentId===d.id)).map(d=>d.id));
 for(const d of b.documents.filter(d=>ids.has(d.id))){
  const label=d.number||d.object||d.type;
  add(d.id+':created','DOCUMENT',d.createdAt,'Document créé',label);
  add(d.id+':finalized','DOCUMENT',d.finalizedAt,'Document finalisé',label);
  add(d.id+':cancelled','DOCUMENT',d.cancelledAt,'Document annulé',label);
  for(const p of d.payments)add(d.id+':payment:'+p.id,'DOCUMENT',p.createdAt,'Paiement enregistré',label+' · date de paiement '+p.date);
 }
 const versions=archiveEntries(base).filter(x=>ids.has(x.entry.document.id)),byId=new Map(versions.map(x=>[x.id,x.entry]));
 for(const {id,entry} of versions)add(id+':version','DOCUMENT',entry.createdAt,'Version V'+entry.version+' enregistrée',entry.document.number);
 for(const m of index){const e=byId.get(m.id);if(e)add(m.id+':pdf','PDF',m.archivedAt,'PDF V'+e.version+' archivé',e.document.number)}
 const registry=parseReminderRegistry(reminders),owned=new Map<string,string>();
 for(const [i,e] of registry.events.entries()){
  if(e.kind==='CREATE'&&e.target.kind===scope.kind&&e.target.id===scope.id&&e.target.createdAt===scope.createdAt)owned.set(e.id,e.reason||'Rappel sans motif');
  if(!owned.has(e.id))continue;
  if(e.kind==='EDIT')owned.set(e.id,e.reason||'Rappel sans motif');
  const title=e.kind==='CREATE'?'Rappel créé':e.kind==='RESCHEDULE'?'Rappel reporté':e.kind==='DONE'?'Rappel clôturé':e.kind==='CANCEL'?'Rappel annulé':e.kind==='EDIT'?'Rappel modifié':'Rappel renouvelé';
  add('reminder:'+i,'RAPPEL',e.at,title,(owned.get(e.id)??'')+('dueDate' in e?' · échéance '+e.dueDate:''));
 }
 return rows.sort((a,b)=>b.at.localeCompare(a.at)||b.id.localeCompare(a.id));
}
