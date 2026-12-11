import type {Client,CommercialDocument} from './types.ts';
import type {ProjectRegistry} from '../data/projectRegistry.ts';
import type {SimulationRegistry} from './smartCalculator/registry.ts';
import {reminderRows,type ReminderTarget} from './osReminderRegistry.ts';
export type SearchKind='DOCUMENT'|'CONTACT'|'PROJECT'|'SIMULATION'|'REMINDER';
export type SearchRow={kind:SearchKind;id:string;title:string;detail:string;stamp:string;target?:ReminderTarget;available:boolean;terms:string[]};
export type SearchSource={clients:readonly Client[];documents:readonly CommercialDocument[];projects?:ProjectRegistry;simulations:SimulationRegistry;reminders:unknown};
const fold=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr').trim().replace(/\s+/g,' ');
const make=(kind:SearchKind,id:string,title:string,detail:string,stamp:string,terms:string[],available=true,target?:ReminderTarget):SearchRow=>({kind,id,title,detail,stamp,terms,available,...(target?{target}:{})});
export function buildOsSearch(s:SearchSource):SearchRow[]{
 const projects=s.projects?.state.projects??[],ids=new Map<string,string>([...s.clients.map(c=>[JSON.stringify(['CONTACT',c.id]),c.createdAt] as const),...projects.map(p=>[JSON.stringify(['PROJECT',p.id]),p.createdAt] as const)]);
 const rows:SearchRow[]=[
 ...s.clients.map(c=>make('CONTACT',c.id,c.company.trim()||c.name.trim()||'Contact sans nom','Contact',c.createdAt,[c.name,c.company,c.phone,c.email,c.ice,c.ifNumber],true,{kind:'CONTACT',id:c.id,createdAt:c.createdAt})),
 ...s.documents.map(d=>make('DOCUMENT',d.id,d.number||d.object||'Brouillon sans numéro',[d.type,d.client,d.status].filter(Boolean).join(' · '),JSON.stringify([d.createdAt,d.updatedAt]),[d.number,d.object,d.client,d.type,...d.lines.map(l=>l.designation)])),
 ...projects.filter(()=>s.projects?.enabled===true).map(p=>make('PROJECT',p.id,p.title,p.status==='ARCHIVED'?'Dossier archivé':'Dossier',p.createdAt,[p.title,p.description],true,{kind:'PROJECT',id:p.id,createdAt:p.createdAt})),
 ...s.simulations.simulations.map(x=>make('SIMULATION',x.id,x.draft.title,'Smart Calculator · '+(x.versions.some(z=>z.revision===x.revision)?'Validée':'Brouillon'),String(x.revision),[x.draft.title,x.draft.kind])),
 ...reminderRows(s.reminders,ids).map(r=>make('REMINDER',r.id,r.reason||'Rappel sans motif',r.dueDate+' · '+(r.status==='OPEN'?'Ouvert':r.status==='DONE'?'Clôturé':'Annulé'),JSON.stringify([r.target,r.updatedAt,r.status,r.dueDate,r.reason]),[r.reason,r.dueDate],!r.orphaned&&(r.target.kind==='CONTACT'||s.projects?.enabled===true),r.target))
 ];
 const seen=new Set<string>();for(const r of rows){const k=JSON.stringify([r.kind,r.id]);if(seen.has(k))throw Error('Identité de recherche ambiguë');seen.add(k)}
 return rows;
}
export function searchOsRows(rows:readonly SearchRow[],query:string,kind:SearchKind|'ALL'='ALL'){
 if(typeof query!=='string'||query.length>160)throw Error('Recherche hors limites');const value=fold(query);if(!value)return [];
 const tokens=value.split(' ');return rows.filter(r=>kind==='ALL'||r.kind===kind).map(r=>{const title=fold(r.title),text=fold([r.title,r.detail,...r.terms].join(' '));return {r,score:tokens.every(t=>text.includes(t))?(title===value?0:title.startsWith(value)?1:title.includes(value)?2:3):99}}).filter(x=>x.score<99).sort((a,b)=>a.score-b.score||a.r.kind.localeCompare(b.r.kind)||a.r.title.localeCompare(b.r.title,'fr')||a.r.id.localeCompare(b.r.id)).map(x=>x.r);
}
export function resolveOsSearch(rows:readonly SearchRow[],reviewed:SearchRow){
 const row=rows.find(r=>r.kind===reviewed.kind&&r.id===reviewed.id);
 if(!row||!row.available||JSON.stringify(row)!==JSON.stringify(reviewed))throw Error('Résultat modifié ou indisponible : actualisez la recherche.');
 return row;
}
