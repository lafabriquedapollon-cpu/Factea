import type {CommercialDocument,IssuerSnapshot} from './types.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {readInvoiceRevisionRegistry} from './invoiceRevisionRegistry.ts';
import type {InvoiceRevisionHistory} from './invoiceRevisionRegistry.ts';
import {assertVersionSource,projectLegacyDocumentTimelines} from './documentVersionCompatibility.ts';
import type {LegacyDocumentVersion} from './documentVersionCompatibility.ts';
import {applyVersionContentPatch,classifyVersion,validateFrozenPresentation,validateVersionDocument,versionContentEqual,versionFixedEqual} from './documentVersion.ts';
import type {AppendDocumentVersionRequest,DocumentVersion,VersionKind} from './documentVersion.ts';

/** Legacy prefix remains authoritative. Only new full snapshots are stored here. */
export type DocumentVersionContinuation={schema:1;documentId:string;sourceAtReview:CommercialDocument;legacyHead:string;legacyCount:number;issuerProvenance:'HISTORICAL'|'CAPTURED_AT_REVIEW';entries:DocumentVersion[]};
const same=(a:unknown,b:unknown)=>recordSnapshot(a)===recordSnapshot(b);
const exact=(x:unknown,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.sort().join(',');
const assert=(ok:unknown,message:string)=>{if(!ok)throw Error(message)};
const iso=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const validReason=(x:unknown)=>typeof x==='string'&&x.trim().length>0&&x.length<=500;
const scoped=(h:InvoiceRevisionHistory|undefined)=>h?{schema:1,histories:[h]}:undefined;
const getHistory=(documents:readonly CommercialDocument[],raw:unknown,id:string)=>readInvoiceRevisionRegistry(raw,documents).histories.find(h=>h.documentId===id);
function prefix(source:CommercialDocument,h:InvoiceRevisionHistory|undefined){
 const timeline=projectLegacyDocumentTimelines([source],scoped(h))[0];
 if(!timeline)throw Error('Document non finalisé');
 return timeline.versions;
}
function legacyKind(parent:LegacyDocumentVersion,document:CommercialDocument):VersionKind{
 const changed=!versionContentEqual(parent.document,document);
 if(parent.kind==='RECTIFICATION_PROPOSAL'||changed&&document.type==='FACTURE')return 'RECTIFICATION_PROPOSAL';
 if(parent.kind==='COMMERCIAL_REVISION'||changed)return 'COMMERCIAL_REVISION';
 return 'PRESENTATION';
}
export const continuationHead=(c:DocumentVersionContinuation|undefined)=>recordSnapshot(c);
export function readDocumentVersionContinuation(raw:DocumentVersionContinuation,documents:readonly CommercialDocument[],legacyRaw:unknown){
 assert(exact(raw,['schema','documentId','sourceAtReview','legacyHead','legacyCount','issuerProvenance','entries'])&&raw.schema===1&&Array.isArray(raw.entries)&&raw.entries.length>0,'Continuation invalide');
 assert(new TextEncoder().encode(recordSnapshot(raw)).length<=16*1024*1024,'Historique trop volumineux');
 const current=documents.find(d=>d.id===raw.documentId);
 if(!current)throw Error('Original absent');
 validateVersionDocument(raw.sourceAtReview);
 assertVersionSource(raw.sourceAtReview,current);
 const h=getHistory(documents,legacyRaw,raw.documentId);
 assert(raw.legacyHead===recordSnapshot(h),'Préfixe historique modifié');
 const old=prefix(raw.sourceAtReview,h),root=old[0].document;
 assert(raw.legacyCount===old.length&&old.length+raw.entries.length<=200,'Numérotation invalide');
 const known=root.issuerSnapshot,issuer=raw.entries[0]?.presentation?.issuer;
 assert(raw.issuerProvenance===(known?'HISTORICAL':'CAPTURED_AT_REVIEW')&&(!known||same(known,issuer)),'Provenance émetteur invalide');
 const parents=new Map<number,LegacyDocumentVersion|DocumentVersion>(old.map(v=>[v.version,v]));
 let last=raw.sourceAtReview.updatedAt;for(const v of old)if(v.createdAt&&v.createdAt>last)last=v.createdAt;
 for(let i=0;i<raw.entries.length;i++){
  const e=raw.entries[i];
  assert(exact(e,['version','parent','kind','document','presentation','reason','createdAt','archive'])&&e.version===old.length+i+1&&e.parent!==null&&Number.isSafeInteger(e.parent)&&e.parent<e.version&&e.archive==='NOT_ARCHIVED'&&iso(e.createdAt)&&e.createdAt>=last&&validReason(e.reason),'Version invalide');
  const parent=parents.get(e.parent!);
  if(!parent)throw Error('Parent absent');
  validateFrozenPresentation(e.presentation);validateVersionDocument(e.document,e.kind==='RECTIFICATION_PROPOSAL');
  assert(versionFixedEqual(parent.document,e.document)&&same(issuer,e.presentation.issuer),'Champ protégé modifié');
  const kind='provenance' in parent?legacyKind(parent,e.document):classifyVersion(parent,e.document,e.presentation);
  assert(e.kind===kind,'Classification incohérente');
  parents.set(e.version,e);last=e.createdAt;
 }
 return {continuation:structuredClone(raw),legacy:old};
}
export type ContinuationRequest=AppendDocumentVersionRequest&{confirmCurrentIssuer?:true};
export function appendDocumentVersionContinuation(existing:DocumentVersionContinuation|undefined,documents:readonly CommercialDocument[],legacyRaw:unknown,id:string,expectedHead:string,expectedSource:string,expectedLegacy:string,request:ContinuationRequest,now:Date):DocumentVersionContinuation{
 assert(continuationHead(existing)===expectedHead,'Historique modifié');
 assert(!existing||existing.documentId===id,'Historique d’un autre document');
 const current=documents.find(d=>d.id===id);
 if(!current)throw Error('Original absent');
 validateVersionDocument(current);
 assert(recordSnapshot(current)===expectedSource,'Document modifié');
 const h=getHistory(documents,legacyRaw,id);
 assert(recordSnapshot(h)===expectedLegacy,'Préfixe historique modifié');
 assert(Number.isFinite(now.getTime())&&validReason(request.reason),'Motif ou date invalide');
 assert(exact(request,request.confirmCurrentIssuer===undefined?['parent','patch','presentation','reason']:['parent','patch','presentation','reason','confirmCurrentIssuer']),'Demande invalide');
 const previous=existing?readDocumentVersionContinuation(existing,documents,legacyRaw):null;
 const old=previous?.legacy??prefix(current,h),root=old[0].document;
 validateFrozenPresentation(request.presentation);
 const known=root.issuerSnapshot;
 if(!existing&&!known)assert(request.confirmCurrentIssuer===true,'Confirmer l’identité actuelle, non historique');
 const issuer:IssuerSnapshot=existing?existing.entries[0].presentation.issuer:known??request.presentation.issuer;
 assert(same(issuer,request.presentation.issuer),'Identité émetteur non modifiable');
 const parent=[...old,...(existing?.entries??[])].find(v=>v.version===request.parent);
 if(!parent)throw Error('Parent absent');
 const document=applyVersionContentPatch(parent.document,request.patch);
 const kind='provenance' in parent?legacyKind(parent,document):classifyVersion(parent,document,request.presentation);
 const entry:DocumentVersion={version:old.length+(existing?.entries.length??0)+1,parent:parent.version,kind,document,presentation:structuredClone(request.presentation),reason:request.reason.trim(),createdAt:now.toISOString(),archive:'NOT_ARCHIVED'};
 const candidate:DocumentVersionContinuation=existing?{...structuredClone(existing),entries:[...structuredClone(existing.entries),entry]}:{schema:1,documentId:id,sourceAtReview:structuredClone(current),legacyHead:recordSnapshot(h),legacyCount:old.length,issuerProvenance:known?'HISTORICAL':'CAPTURED_AT_REVIEW',entries:[entry]};
 return readDocumentVersionContinuation(candidate,documents,legacyRaw).continuation;
}
export function mergeDocumentVersionContinuations(local:DocumentVersionContinuation|undefined,incoming:DocumentVersionContinuation|undefined,localDocs:readonly CommercialDocument[],localLegacy:unknown,incomingDocs:readonly CommercialDocument[],incomingLegacy:unknown,resultDocs:readonly CommercialDocument[],resultLegacy:unknown){
 const a=local?readDocumentVersionContinuation(local,localDocs,localLegacy).continuation:undefined,b=incoming?readDocumentVersionContinuation(incoming,incomingDocs,incomingLegacy).continuation:undefined;
 let chosen=a??b;
 if(a&&b){
  const {entries:ae,...ar}=a,{entries:be,...br}=b;
  assert(same(ar,br),'Origines de continuation divergentes');
  for(let i=0;i<Math.min(ae.length,be.length);i++)assert(same(ae[i],be[i]),'Versions divergentes : restauration refusée');
  chosen=ae.length>=be.length?a:b;
 }
 return chosen?readDocumentVersionContinuation(chosen,resultDocs,resultLegacy).continuation:undefined;
}
