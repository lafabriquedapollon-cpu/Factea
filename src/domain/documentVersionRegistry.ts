import type {CommercialDocument} from './types.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {readInvoiceRevisionRegistry} from './invoiceRevisionRegistry.ts';
import {appendDocumentVersion,initializeDocumentVersionChain,documentVersionHead} from './documentVersion.ts';
import type {DocumentVersionChain,FrozenPresentation} from './documentVersion.ts';
import {readNativeDocumentVersionRegistry,mergeNativeDocumentVersionRegistries} from './documentVersionCompatibility.ts';
import {appendDocumentVersionContinuation,readDocumentVersionContinuation,mergeDocumentVersionContinuations,continuationHead} from './documentVersionContinuation.ts';
import type {DocumentVersionContinuation,ContinuationRequest} from './documentVersionContinuation.ts';
export type UnifiedVersionRegistry={schema:1;native:DocumentVersionChain[];continuations:DocumentVersionContinuation[]};
const same=(a:unknown,b:unknown)=>recordSnapshot(a)===recordSnapshot(b);
const exact=(x:unknown,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.sort().join(',');
const assert=(ok:unknown,message:string)=>{if(!ok)throw Error(message)};
const order=<T extends {documentId:string}>(items:T[])=>items.sort((a,b)=>a.documentId<b.documentId?-1:a.documentId>b.documentId?1:0);
export const unifiedVersionHead=(r:UnifiedVersionRegistry)=>recordSnapshot(r);
export function readUnifiedVersionRegistry(raw:unknown,documents:readonly CommercialDocument[],legacyRaw:unknown):UnifiedVersionRegistry{
 const legacy=readInvoiceRevisionRegistry(legacyRaw,documents);
 if(raw===undefined)return {schema:1,native:[],continuations:[]};
 assert(exact(raw,['schema','native','continuations']),'Registre unifié invalide');
 const r=raw as UnifiedVersionRegistry;
 assert(r.schema===1&&Array.isArray(r.native)&&Array.isArray(r.continuations)&&r.native.length+r.continuations.length<=500,'Registre unifié invalide');
 assert(new TextEncoder().encode(recordSnapshot(r)).byteLength<=64*1024*1024,'Registre trop volumineux');
 const n=readNativeDocumentVersionRegistry({schema:1,chains:r.native},documents),ids=new Set(n.chains.map(c=>c.documentId));
 assert(!legacy.histories.some(h=>ids.has(h.documentId)),'Deux historiques concurrents');
 for(const c of r.continuations){
  assert(!ids.has(c.documentId),'Deux historiques concurrents');
  readDocumentVersionContinuation(c,documents,legacy);ids.add(c.documentId);
 }
 return {schema:1,native:order(n.chains),continuations:order(structuredClone(r.continuations))};
}
export function assertLegacyWriterAllowed(r:UnifiedVersionRegistry,id:string){
 assert(!r.native.some(c=>c.documentId===id)&&!r.continuations.some(c=>c.documentId===id),'Historique géré par le moteur unifié');
}
export function registerIssuedVersion(raw:unknown,documents:readonly CommercialDocument[],legacyRaw:unknown,id:string,expectedHead:string,presentation:FrozenPresentation){
 const r=readUnifiedVersionRegistry(raw,documents,legacyRaw);
 assert(unifiedVersionHead(r)===expectedHead,'Historique modifié');
 assertLegacyWriterAllowed(r,id);
 assert(!readInvoiceRevisionRegistry(legacyRaw,documents).histories.some(h=>h.documentId===id),'Historique antérieur existant');
 const d=documents.find(x=>x.id===id);if(!d)throw Error('Original absent');
 return readUnifiedVersionRegistry({...r,native:[...r.native,initializeDocumentVersionChain(d,presentation)]},documents,legacyRaw);
}
export function appendUnifiedVersion(raw:unknown,documents:readonly CommercialDocument[],legacyRaw:unknown,id:string,expectedHead:string,expectedSource:string,expectedLegacy:string,request:ContinuationRequest,now:Date){
 const r=readUnifiedVersionRegistry(raw,documents,legacyRaw);
 assert(unifiedVersionHead(r)===expectedHead,'Historique modifié');
 const d=documents.find(x=>x.id===id);if(!d)throw Error('Original absent');
 const h=readInvoiceRevisionRegistry(legacyRaw,documents).histories.find(x=>x.documentId===id);
 assert(recordSnapshot(h)===expectedLegacy,'Préfixe historique modifié');
 const native=r.native.find(c=>c.documentId===id);
 if(native){
  const {confirmCurrentIssuer,...req}=request;assert(confirmCurrentIssuer===undefined,'Confirmation non applicable');
  const next=appendDocumentVersion(native,d,documentVersionHead(native),expectedSource,req,now);
  return readUnifiedVersionRegistry({...r,native:r.native.map(c=>c.documentId===id?next:c)},documents,legacyRaw);
 }
 const existing=r.continuations.find(c=>c.documentId===id),next=appendDocumentVersionContinuation(existing,documents,legacyRaw,id,continuationHead(existing),expectedSource,expectedLegacy,request,now);
 return readUnifiedVersionRegistry({...r,continuations:[...r.continuations.filter(c=>c.documentId!==id),next]},documents,legacyRaw);
}
export function mergeUnifiedVersionRegistries(local:unknown,incoming:unknown,localDocs:readonly CommercialDocument[],localLegacy:unknown,incomingDocs:readonly CommercialDocument[],incomingLegacy:unknown,resultDocs:readonly CommercialDocument[],resultLegacy:unknown){
 const a=readUnifiedVersionRegistry(local,localDocs,localLegacy),b=readUnifiedVersionRegistry(incoming,incomingDocs,incomingLegacy);
 const native=mergeNativeDocumentVersionRegistries({schema:1,chains:a.native},{schema:1,chains:b.native},localDocs,incomingDocs,resultDocs).chains;
 const ids=new Set([...a.continuations,...b.continuations].map(c=>c.documentId)),continuations:DocumentVersionContinuation[]=[];
 for(const id of ids){const c=mergeDocumentVersionContinuations(a.continuations.find(x=>x.documentId===id),b.continuations.find(x=>x.documentId===id),localDocs,localLegacy,incomingDocs,incomingLegacy,resultDocs,resultLegacy);if(c)continuations.push(c)}
 return readUnifiedVersionRegistry({schema:1,native,continuations},resultDocs,resultLegacy);
}
