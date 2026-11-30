import {validDate} from './documents.ts';
import {calculate} from './finance.ts';
import {parseContractSchedule,contractOccurrences,occurrenceKey} from './contractSchedule.ts';
import type {ContractSchedule} from './contractSchedule.ts';
import type {Client,Line,CommercialDocument} from './types.ts';
export type ContractTerms={title:string;object:string;lines:Omit<Line,'designationMarks'>[];globalDiscountPercent:number;paymentDelayDays:number};
export type ContractStatus='ACTIVE'|'PAUSED'|'ENDED';
export type LifecycleCommand=
 |{kind:'ENABLE';enabled:boolean}
 |{kind:'CREATE';id:string;clientId:string;schedule:ContractSchedule;terms:ContractTerms;renewsId:string|null}
 |{kind:'REVISE';id:string;effectiveDate:string;terms:ContractTerms}
 |{kind:'STATUS';id:string;effectiveDate:string;status:ContractStatus;reason:string};
export type OccurrenceCommand={kind:'PREPARE';id:string;scheduledDate:string;documentId:string}|{kind:'SKIP';id:string;scheduledDate:string;reason:string}|{kind:'ABANDON';id:string;scheduledDate:string;reason:string};
export type ContractCommand=LifecycleCommand|OccurrenceCommand;
export type HandledOccurrence={key:string;contractId:string;scheduledDate:string;clientId:string;preparedOn:string;documentId:string|null;status:'PREPARED'|'SKIPPED'|'ABANDONED';reason:string};
export type ContractEvent={recordedOn:string;command:ContractCommand};
export type ContractRegistry={version:1;revision:number;events:ContractEvent[]};
export type ContractView={id:string;clientId:string;schedule:ContractSchedule;renewsId:string|null;timeline:{effectiveDate:string;status:ContractStatus;terms:ContractTerms;reason:string}[]};
export type ContractRefs={clients:readonly Pick<Client,'id'>[];documents?:readonly CommercialDocument[]};
const fail=(s:string):never=>{throw Error(s)};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=(x:Record<string,unknown>,k:readonly string[])=>Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const text=(v:unknown,max:number,multiline=false):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!(multiline?/[\u0000-\u0008\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(v);
const id=(v:unknown):v is string=>text(v,200);
const date=(v:unknown):v is string=>typeof v==='string'&&v.slice(0,4)!=='0000'&&validDate(v);
const num=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const status=(v:unknown):v is ContractStatus=>v==='ACTIVE'||v==='PAUSED'||v==='ENDED';
export const CONTRACT_MAX_EVENTS=20000;
export const emptyContractRegistry=():ContractRegistry=>({version:1,revision:0,events:[]});
function parseLine(v:unknown):ContractTerms['lines'][number]{
 if(!obj(v)||!keys(v,['id','designation','unit','quantity','unitPriceHT','vatRate','discountPercent'])||!id(v.id)||!text(v.designation,20000,true)||!text(v.unit,100)||!num(v.quantity,Number.MIN_VALUE,1e9)||!num(v.unitPriceHT,0,1e9)||!num(v.vatRate,0,100)||!num(v.discountPercent,0,100))return fail('Ligne contractuelle invalide.');
 return {id:v.id,designation:v.designation,unit:v.unit,quantity:v.quantity,unitPriceHT:v.unitPriceHT,vatRate:v.vatRate,discountPercent:v.discountPercent};
}
export function parseContractTerms(v:unknown):ContractTerms{
 if(!obj(v)||!keys(v,['title','object','lines','globalDiscountPercent','paymentDelayDays'])||!text(v.title,160)||!text(v.object,20000,true)||!Array.isArray(v.lines)||v.lines.length<1||v.lines.length>100||!num(v.globalDiscountPercent,0,100)||!num(v.paymentDelayDays,0,365)||!Number.isInteger(v.paymentDelayDays))return fail('Conditions contractuelles invalides.');
 const lines=v.lines.map(parseLine);if(new Set(lines.map(l=>l.id)).size!==lines.length)return fail('Ligne contractuelle dupliquée.');
 const terms={title:v.title,object:v.object,lines,globalDiscountPercent:v.globalDiscountPercent,paymentDelayDays:v.paymentDelayDays};
 if(Object.values(calculate(terms)).some(n=>!Number.isSafeInteger(Math.round(n*100))||n<0))return fail('Montant contractuel hors limite sûre.');
 return terms;
}
function parseCommand(v:unknown):ContractCommand{
 if(!obj(v))return fail('Commande contrat invalide.');
 if(v.kind==='ENABLE'&&keys(v,['kind','enabled'])&&typeof v.enabled==='boolean')return {kind:'ENABLE',enabled:v.enabled};
 if(v.kind==='CREATE'&&keys(v,['kind','id','clientId','schedule','terms','renewsId'])&&id(v.id)&&id(v.clientId)&&(v.renewsId===null||id(v.renewsId)))return {kind:'CREATE',id:v.id,clientId:v.clientId,schedule:parseContractSchedule(v.schedule),terms:parseContractTerms(v.terms),renewsId:v.renewsId};
 if(v.kind==='REVISE'&&keys(v,['kind','id','effectiveDate','terms'])&&id(v.id)&&date(v.effectiveDate))return {kind:'REVISE',id:v.id,effectiveDate:v.effectiveDate,terms:parseContractTerms(v.terms)};
 if(v.kind==='STATUS'&&keys(v,['kind','id','effectiveDate','status','reason'])&&id(v.id)&&date(v.effectiveDate)&&status(v.status)&&text(v.reason,500,true))return {kind:'STATUS',id:v.id,effectiveDate:v.effectiveDate,status:v.status,reason:v.reason};
 if(v.kind==='PREPARE'&&keys(v,['kind','id','scheduledDate','documentId'])&&id(v.id)&&date(v.scheduledDate)&&id(v.documentId))return {kind:'PREPARE',id:v.id,scheduledDate:v.scheduledDate,documentId:v.documentId};
 if((v.kind==='SKIP'||v.kind==='ABANDON')&&keys(v,['kind','id','scheduledDate','reason'])&&id(v.id)&&date(v.scheduledDate)&&text(v.reason,500,true))return {kind:v.kind,id:v.id,scheduledDate:v.scheduledDate,reason:v.reason};
 return fail('Commande contrat invalide.');
}
/** Replay is the only authority. Terms and status events cannot be retroactive.
 * The schedule anchor is immutable; renewal is a new contract after the predecessor ends.
 * A status date is the first day in the new state; a schedule end is inclusive. */
export function readContractRegistry(raw:unknown,refs:ContractRefs){
 if(raw===undefined)raw=emptyContractRegistry();
 if(!obj(raw)||!keys(raw,['version','revision','events'])||raw.version!==1||!Array.isArray(raw.events)||raw.events.length>CONTRACT_MAX_EVENTS||raw.revision!==raw.events.length)return fail('Registre contrats invalide.');
 const clients=new Set(refs.clients.map(c=>c.id));if(clients.size!==refs.clients.length)return fail('Clients ambigus.');
 const byId=new Map<string,ContractView>(),renewed=new Set<string>(),events:ContractEvent[]=[];
 const handled=new Map<string,HandledOccurrence>(),reservedDocs=new Set<string>(),latestHandled=new Map<string,string>();
 let enabled=false,lastDate='';
 for(const x of raw.events){
  if(!obj(x)||!keys(x,['recordedOn','command'])||!date(x.recordedOn)||x.recordedOn<lastDate)return fail('Journal contrats hors ordre.');
  const today=x.recordedOn,c=parseCommand(x.command);
  if(c.kind==='ENABLE'){if(c.enabled===enabled)return fail('Changement de module redondant.');enabled=c.enabled}
  else{
   if(!enabled)return fail('Module contrats désactivé.');
   if(c.kind==='CREATE'){
    if(byId.has(c.id)||!clients.has(c.clientId)||c.schedule.startDate<today)return fail('Contrat dupliqué, client absent ou démarrage rétroactif.');
    if(c.renewsId!==null){
     const p=byId.get(c.renewsId),last=p?.timeline.at(-1);
     const ended=!!p&&!!last&&(last.status==='ENDED'&&c.schedule.startDate>=last.effectiveDate||p.schedule.endDate!==null&&c.schedule.startDate>p.schedule.endDate);
     if(!p||p.clientId!==c.clientId||renewed.has(p.id)||!ended)return fail('Renouvellement incompatible ou déjà enregistré.');
     renewed.add(p.id);
    }
    byId.set(c.id,{id:c.id,clientId:c.clientId,schedule:c.schedule,renewsId:c.renewsId,timeline:[{effectiveDate:c.schedule.startDate,status:'ACTIVE',terms:c.terms,reason:'Création'}]});
   }else if(c.kind==='PREPARE'||c.kind==='SKIP'||c.kind==='ABANDON'){
    const p=byId.get(c.id),key=occurrenceKey(c.id,c.scheduledDate),prior=handled.get(key);
    if(!p||c.scheduledDate>today)return fail('Échéance contractuelle invalide.');
    if(c.kind==='ABANDON'){
     if(prior?.status!=='PREPARED')return fail('Abandon impossible : aucun brouillon réservé.');
     handled.set(key,{...prior,status:'ABANDONED',reason:c.reason});
    }else{
     if(prior)return fail('Échéance déjà traitée.');
     if(!contractOccurrences(p.id,p.schedule,c.scheduledDate,c.scheduledDate,1).occurrences.length||contractStateAt(p,c.scheduledDate).status!=='ACTIVE')return fail('Échéance non active ou inexistante.');
     if(c.kind==='PREPARE'){if(reservedDocs.has(c.documentId))return fail('Document contractuel déjà réservé.');reservedDocs.add(c.documentId)}
     handled.set(key,{key,contractId:p.id,scheduledDate:c.scheduledDate,clientId:p.clientId,preparedOn:today,documentId:c.kind==='PREPARE'?c.documentId:null,status:c.kind==='PREPARE'?'PREPARED':'SKIPPED',reason:c.kind==='SKIP'?c.reason:''});
     if(c.scheduledDate>(latestHandled.get(p.id)??''))latestHandled.set(p.id,c.scheduledDate);
    }
   }else{
    const p=byId.get(c.id),last=p?.timeline.at(-1);
    if(!p||!last||last.status==='ENDED'||c.effectiveDate<today||c.effectiveDate<=last.effectiveDate||p.schedule.endDate!==null&&c.effectiveDate>p.schedule.endDate)return fail('Modification rétroactive, hors période ou contrat terminé.');
    if(c.effectiveDate<=(latestHandled.get(c.id)??''))return fail('Échéance déjà traitée : modification historique refusée.');
    if(c.kind==='REVISE'){
     if(c.effectiveDate<=today)return fail('Nouvelles conditions uniquement à une date future.');
     p.timeline.push({effectiveDate:c.effectiveDate,status:last.status,terms:c.terms,reason:'Révision des conditions'});
    }else{
     if(c.status===last.status)return fail('Statut inchangé.');
     p.timeline.push({effectiveDate:c.effectiveDate,status:c.status,terms:last.terms,reason:c.reason});
    }
   }
  }
  events.push({recordedOn:today,command:c});lastDate=today;
 }
 const registry:ContractRegistry={version:1,revision:events.length,events};
 if(refs.documents!==undefined){const docs=new Map(refs.documents.map(d=>[d.id,d]));if(docs.size!==refs.documents.length)return fail('Documents ambigus.');for(const o of handled.values()){
  if(o.documentId===null)continue;const d=docs.get(o.documentId);
  if(o.status==='ABANDONED'){if(d)return fail('Brouillon abandonné : réutilisation interdite.');continue}
  if(!d||d.type!=='FACTURE'||d.clientId!==o.clientId||!date(d.date)||d.date<o.preparedOn||!['DRAFT','FINALIZED','PAID','CANCELLED'].includes(d.status))return fail('Facture contractuelle absente ou incompatible : abandon explicite requis pour un brouillon.');
 }}
 return {registry,enabled,contracts:[...byId.values()],handled:[...handled.values()]};
}
export function appendContractCommand(raw:unknown,expectedRevision:number,command:ContractCommand,refs:ContractRefs,today:string,previousRefs:ContractRefs=refs):ContractRegistry{
 const {registry}=readContractRegistry(raw,previousRefs);
 if(registry.revision!==expectedRevision)return fail('Contrats modifiés : actualisez.');
 return readContractRegistry({version:1,revision:registry.revision+1,events:[...registry.events,{recordedOn:today,command}]},refs).registry;
}
/** Contract lifecycle at a civil date, not the last scheduled future status. */
export function contractStateAt(c:ContractView,day:string){
 if(!date(day))return fail('Date de consultation invalide.');
 const entry=[...c.timeline].reverse().find(x=>x.effectiveDate<=day);
 if(!entry)return {status:'PENDING' as const,terms:null};
 return {status:c.schedule.endDate!==null&&day>c.schedule.endDate?'ENDED' as const:entry.status,terms:structuredClone(entry.terms)};
}
export function contractAgenda(raw:unknown,refs:ContractRefs,contractId:string,from:string,to:string,limit?:number){
 const r=readContractRegistry(raw,refs),c=r.contracts.find(x=>x.id===contractId);if(!c)return fail('Contrat introuvable.');
 const page=contractOccurrences(c.id,c.schedule,from,to,limit);
 const handled=new Map(r.handled.map(o=>[o.key,o]));return {...page,enabled:r.enabled,occurrences:page.occurrences.map(o=>({...o,...contractStateAt(c,o.date),handled:handled.get(o.key)??null}))};
}
/** C preparation: restore only a normalized append-only prefix. Old backups may
 * preserve contracts but must retain their clients; no silent deletion on OFF. */
export function restoredContracts(current:unknown,incoming:unknown,currentRefs:ContractRefs,nextRefs:ContractRefs):ContractRegistry|undefined{
 const old=current===undefined?undefined:readContractRegistry(current,currentRefs).registry;
 if(incoming===undefined)return old===undefined?undefined:readContractRegistry(old,nextRefs).registry;
 const next=readContractRegistry(incoming,nextRefs).registry;
 if(old&&(next.revision<old.revision||old.events.some((e,i)=>JSON.stringify(e)!==JSON.stringify(next.events[i]))))return fail('Restauration refusée : historique des contrats absent ou en conflit.');
 return next;
}
