import type {CommercialDocument} from './types.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {reviewInvoiceRevision} from './invoiceRevision.ts';
import type {RevisionRequest,InvoiceRevisionProposal} from './invoiceRevision.ts';
import {validateIssuerSnapshot} from './issuer.ts';
import {recordedInvoiceBalance,validateDocument,localDate,validDate} from './documents.ts';

/** Candidate unified history. Historical correction entries retain their exact wire bytes. */
export type InvoiceCorrectionEntry={
 version:number;reviewedSource:CommercialDocument;request:RevisionRequest;reviewedAt:string;reviewDay:string;
};
export type PresentationRequest={hideDate:boolean;clientBankName:string;reason:string;confirmed:true};
export type InvoicePresentationEntry={kind:'PRESENTATION';version:number;reviewedSource:CommercialDocument;presentation:PresentationRequest;reviewedAt:string;reviewDay:string};
export type InvoiceRevisionEntry=InvoiceCorrectionEntry|InvoicePresentationEntry;
const isPresentation=(e:InvoiceRevisionEntry):e is InvoicePresentationEntry=>'kind' in e&&e.kind==='PRESENTATION';
export type InvoiceRevisionHistory={documentId:string;original:CommercialDocument;entries:InvoiceRevisionEntry[]};
export type InvoiceRevisionRegistry={schema:1;histories:InvoiceRevisionHistory[]};
const empty=():InvoiceRevisionRegistry=>({schema:1,histories:[]});
const exact=(x:unknown,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===[...keys].sort().join(',');
const same=(x:unknown,y:unknown)=>recordSnapshot(x)===recordSnapshot(y);
const iso=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const maxBytes=8*1024*1024,maxHistories=500,maxEntries=100;
function fail(s:string):never{throw Error(s)}
function sizeGuard(value:unknown){
 const s=recordSnapshot(value);
 if(s.length>maxBytes||new TextEncoder().encode(s).byteLength>maxBytes)fail('Registre des révisions trop volumineux');
}
function invariant(d:CommercialDocument){
 const {status:_,payments:__,paymentMethod:___,updatedAt:____,paidAt:_____,cancelledAt:______,...fixed}=d;
 return fixed;
}
function checkedSource(d:CommercialDocument){
 if(!d||typeof d!=='object'||d.type!=='FACTURE'||!['FINALIZED','PAID'].includes(d.status)||typeof d.id!=='string'||!d.id||typeof d.number!=='string'||!d.number.trim()||!iso(d.finalizedAt)||!iso(d.createdAt)||!iso(d.updatedAt)||!Array.isArray(d.payments)||!Array.isArray(d.lines)||!recordedInvoiceBalance(d)||validateDocument(d).length)fail('Original de révision invalide');
 if(d.issuerSnapshot!==undefined)validateIssuerSnapshot(d.issuerSnapshot);
}
function compatible(previous:CommercialDocument,current:CommercialDocument){
 if(!current||!['FINALIZED','PAID','CANCELLED'].includes(current.status)||!same(invariant(previous),invariant(current))||!Array.isArray(current.payments)||previous.payments.some(p=>!current.payments.some(q=>same(p,q)))||(previous.status==='PAID'&&!['PAID','CANCELLED'].includes(current.status))||(previous.status==='CANCELLED'&&current.status!=='CANCELLED'))fail('Facture d’origine en conflit avec le registre');
}
function replay(entry:InvoiceCorrectionEntry):InvoiceRevisionProposal{
 return reviewInvoiceRevision(entry.reviewedSource,recordSnapshot(entry.reviewedSource),entry.request,new Date(entry.reviewedAt),entry.reviewDay);
}
function checkedPresentation(e:InvoicePresentationEntry,prior:PresentationRequest|undefined){
 const p=e.presentation;
 if(!exact(p,['hideDate','clientBankName','reason','confirmed'])||typeof p.hideDate!=='boolean'||typeof p.clientBankName!=='string'||p.clientBankName.length>120||p.clientBankName!==p.clientBankName.trim()||/[^\x20-\x7e\xa0-\xff\u0152\u0153\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac]/u.test(p.clientBankName)||typeof p.reason!=='string'||!p.reason.trim()||p.reason.length>500||p.confirmed!==true)fail('Présentation invalide');
 if(!validDate(e.reviewDay)||Math.abs(Date.parse(e.reviewDay+'T12:00:00Z')-Date.parse(e.reviewedAt))>36*3600000)fail('Jour de présentation incohérent');
 if(p.hideDate===(prior?.hideDate??false)&&p.clientBankName===(prior?.clientBankName??''))fail('Aucune modification de présentation');
}
export function readInvoiceRevisionRegistry(raw:unknown,documents:readonly CommercialDocument[]):InvoiceRevisionRegistry{
 if(raw===undefined)return empty();
 sizeGuard(raw);
 if(!exact(raw,['schema','histories']))fail('Registre des révisions invalide');
 const reg=raw as InvoiceRevisionRegistry;
 if(reg.schema!==1||!Array.isArray(reg.histories)||reg.histories.length>maxHistories)fail('Registre des révisions invalide');
 const refs=new Map<string,CommercialDocument>();for(const d of documents){if(refs.has(d.id))fail('Documents dupliqués');refs.set(d.id,d)}
 const ids=new Set<string>();
 for(const h of reg.histories){
  if(!exact(h,['documentId','original','entries'])||typeof h.documentId!=='string'||ids.has(h.documentId)||!Array.isArray(h.entries)||!h.entries.length||h.entries.length>maxEntries)fail('Historique de révisions invalide');
  ids.add(h.documentId);checkedSource(h.original);
  const current=refs.get(h.documentId);
  if(!current||h.original.id!==h.documentId)fail('Facture source absente');
  compatible(h.original,current);
  let previous=h.original,last=h.original.finalizedAt,priorPresentation:PresentationRequest|undefined;
  for(let i=0;i<h.entries.length;i++){
   const e=h.entries[i];
   if(!e||typeof e!=='object'||!(isPresentation(e)?exact(e,['kind','version','reviewedSource','presentation','reviewedAt','reviewDay']):exact(e,['version','reviewedSource','request','reviewedAt','reviewDay']))||e.version!==i+2||!iso(e.reviewedAt)||e.reviewedAt<last||typeof e.reviewDay!=='string')fail('Ordre de révisions invalide');
   checkedSource(e.reviewedSource);compatible(previous,e.reviewedSource);compatible(e.reviewedSource,current);
   if(i===0&&!same(h.original,e.reviewedSource))fail('Premier original incohérent');
   if(e.reviewedAt<e.reviewedSource.updatedAt)fail('Revue antérieure à la source');
   if(isPresentation(e)){checkedPresentation(e,priorPresentation);priorPresentation=e.presentation}else replay(e);
   previous=e.reviewedSource;last=e.reviewedAt;
  }
 }
 return structuredClone(reg);
}
export const revisionRegistryHead=(registry:InvoiceRevisionRegistry)=>recordSnapshot(registry);
export function appendInvoiceRevision(raw:unknown,documents:readonly CommercialDocument[],documentId:string,expectedRegistry:string,expectedSource:string,request:RevisionRequest,now:Date):InvoiceRevisionRegistry{
 const reg=readInvoiceRevisionRegistry(raw,documents);
 if(revisionRegistryHead(reg)!==expectedRegistry)fail('Historique modifié depuis la revue');
 const source=documents.find(d=>d.id===documentId);
 if(!source)throw Error('Facture source absente');
 checkedSource(source);
 const proposal=reviewInvoiceRevision(source,expectedSource,request,now);
 const h=reg.histories.find(x=>x.documentId===documentId);
 const entry:InvoiceCorrectionEntry={version:(h?.entries.length??0)+2,reviewedSource:structuredClone(source),request:structuredClone(request),reviewedAt:proposal.reviewedAt,reviewDay:proposal.reviewDay};
 const histories=h?reg.histories.map(x=>x===h?{...x,entries:[...x.entries,entry]}:x):[...reg.histories,{documentId,original:structuredClone(source),entries:[entry]}];
 return readInvoiceRevisionRegistry({schema:1,histories:histories.sort((a,b)=>a.documentId<b.documentId?-1:a.documentId>b.documentId?1:0)},documents);
}
export function appendInvoicePresentation(raw:unknown,documents:readonly CommercialDocument[],documentId:string,expectedRegistry:string,expectedSource:string,request:PresentationRequest,now:Date):InvoiceRevisionRegistry{
 const reg=readInvoiceRevisionRegistry(raw,documents);
 if(revisionRegistryHead(reg)!==expectedRegistry)fail('Historique modifié depuis la revue');
 const source=documents.find(d=>d.id===documentId);
 if(!source)fail('Facture source absente');
 checkedSource(source);
 if(recordSnapshot(source)!==expectedSource)fail('Facture modifiée depuis la revue');
 if(!Number.isFinite(now.getTime()))fail('Date de revue invalide');
 const h=reg.histories.find(x=>x.documentId===documentId);
 const entry:InvoicePresentationEntry={kind:'PRESENTATION',version:(h?.entries.length??0)+2,reviewedSource:structuredClone(source),presentation:structuredClone(request),reviewedAt:now.toISOString(),reviewDay:localDate(now)};
 const histories=h?reg.histories.map(x=>x===h?{...x,entries:[...x.entries,entry]}:x):[...reg.histories,{documentId,original:structuredClone(source),entries:[entry]}];
 return readInvoiceRevisionRegistry({schema:1,histories:histories.sort((a,b)=>a.documentId<b.documentId?-1:a.documentId>b.documentId?1:0)},documents);
}
export function invoiceRevisionHistory(raw:unknown,documents:readonly CommercialDocument[],documentId:string){
 const h=readInvoiceRevisionRegistry(raw,documents).histories.find(x=>x.documentId===documentId);
 return h?{original:structuredClone(h.original),versions:h.entries.filter((e):e is InvoiceCorrectionEntry=>!isPresentation(e)).map(e=>({version:e.version,proposal:replay(e)})),allVersions:h.entries.map(e=>isPresentation(e)?{kind:'PRESENTATION' as const,version:e.version,reviewedAt:e.reviewedAt,presentation:structuredClone(e.presentation)}:{kind:'RECTIFICATION' as const,version:e.version,reviewedAt:e.reviewedAt,proposal:replay(e)})}:null;
}
/** Restore only a common prefix, never delete local history or auto-resolve divergent revisions.
 * Validate both histories against their own and the resulting document set in the same transaction. */
export function mergeInvoiceRevisionRegistries(local:unknown,incoming:unknown,localDocs:readonly CommercialDocument[],incomingDocs:readonly CommercialDocument[],resultDocs:readonly CommercialDocument[]):InvoiceRevisionRegistry{
 const a=readInvoiceRevisionRegistry(local,localDocs),b=readInvoiceRevisionRegistry(incoming,incomingDocs);
 const histories=new Map(a.histories.map(h=>[h.documentId,h]));
 for(const h of b.histories){
  const old=histories.get(h.documentId);
  if(!old){histories.set(h.documentId,h);continue}
  if(!same(old.original,h.original))fail('Conflit d’original à la restauration');
  for(let i=0;i<Math.min(old.entries.length,h.entries.length);i++)if(!same(old.entries[i],h.entries[i]))fail('Révisions divergentes : restauration refusée');
  if(h.entries.length>old.entries.length)histories.set(h.documentId,h);
 }
 return readInvoiceRevisionRegistry({schema:1,histories:[...histories.values()].sort((a,b)=>a.documentId<b.documentId?-1:a.documentId>b.documentId?1:0)},resultDocs);
}
