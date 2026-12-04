import type {CommercialDocument,IssuerSnapshot} from './types.ts';
import {showDate,recordedInvoiceBalance} from './documents.ts';
import {readInvoiceRevisionRegistry} from './invoiceRevisionRegistry.ts';
import {reviewInvoiceRevision} from './invoiceRevision.ts';
import type {InvoiceRevisionProposal} from './invoiceRevision.ts';
import {updateMarks} from './richText.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {readDocumentVersionChain} from './documentVersion.ts';
import type {DocumentVersionChain,VersionKind} from './documentVersion.ts';

/** U1b1: read-only projection of existing records, never synthesize an emission or an archived PDF. */
export type LegacyDocumentVersion={
 version:number;kind:VersionKind;document:CommercialDocument;
 provenance:'LEGACY_ORIGINAL_RECORD'|'LEGACY_CURRENT_RECORD'|'LEGACY_PRESENTATION'|'LEGACY_RECTIFICATION';
 parent:null; // The old format did not record a parent choice.
 renderBaseVersion:number; // What the old renderer actually used, not the inferred editing lineage.
 presentation:{hideDate:boolean;clientBankName:string|null;theme:null;issuer:IssuerSnapshot|null;otherOptions:'UNKNOWN'};
 createdAt:string|null;reason:string|null;archive:'UNKNOWN';
 proposal:InvoiceRevisionProposal|null;
};
export type LegacyDocumentTimeline={documentId:string;versions:LegacyDocumentVersion[];linkedQuoteSourceId:string|null};
const same=(a:unknown,b:unknown)=>recordSnapshot(a)===recordSnapshot(b);
const rootFields=(d:CommercialDocument)=>{const {status,payments,paymentMethod,updatedAt,paidAt,cancelledAt,...root}=d;return root};
const legacyView=(d:CommercialDocument,version:number,kind:VersionKind,provenance:LegacyDocumentVersion['provenance'],hideDate:boolean,bank:string|null,createdAt:string|null,reason:string|null,proposal:InvoiceRevisionProposal|null):LegacyDocumentVersion=>({
 version,kind,document:structuredClone(d),provenance,parent:null,renderBaseVersion:1,presentation:{hideDate,clientBankName:bank,theme:null,issuer:d.issuerSnapshot?structuredClone(d.issuerSnapshot):null,otherOptions:'UNKNOWN'},createdAt,reason,archive:'UNKNOWN',proposal:structuredClone(proposal)
});
export function projectLegacyDocumentTimelines(documents:readonly CommercialDocument[],raw:unknown):LegacyDocumentTimeline[]{
 const registry=readInvoiceRevisionRegistry(raw,documents);
 const ids=new Set<string>();
 for(const d of documents){if(!d.id||ids.has(d.id))throw Error('Documents dupliqués');ids.add(d.id)}
 const histories=new Map(registry.histories.map(h=>[h.documentId,h]));
 const quoteIds=new Set(documents.filter(d=>d.type==='DEVIS').map(d=>d.id));
 return documents.filter(d=>d.status!=='DRAFT').map(d=>{
  const h=histories.get(d.id),root=h?.original??d;
  // For pre-existing documents, the record time is not proof of a V1 emission snapshot.
  const versions:LegacyDocumentVersion[]=[legacyView(root,1,'ORIGINAL',h?'LEGACY_ORIGINAL_RECORD':'LEGACY_CURRENT_RECORD',!showDate(root),null,null,null,null)];
  for(const v of h?.entries??[]){
   if('kind' in v&&v.kind==='PRESENTATION'){
    versions.push(legacyView(root,v.version,'PRESENTATION','LEGACY_PRESENTATION',v.presentation.hideDate,v.presentation.clientBankName,v.reviewedAt,v.presentation.reason,null));
   }else{
    const correction=v as Extract<typeof v,{request:unknown}>;
    const proposal=reviewInvoiceRevision(correction.reviewedSource,recordSnapshot(correction.reviewedSource),correction.request,new Date(correction.reviewedAt),correction.reviewDay);
    const candidate={...structuredClone(root),...structuredClone(proposal.fields),objectMarks:updateMarks(root.object,proposal.fields.object,root.objectMarks??[])};
    versions.push(legacyView(candidate,v.version,'RECTIFICATION_PROPOSAL','LEGACY_RECTIFICATION',false,null,v.reviewedAt,proposal.reason,proposal));
   }
  }
  // Quote revisions are separate numbered records. Keep their own identities and the recorded link.
  return {documentId:d.id,versions,linkedQuoteSourceId:d.type==='DEVIS'&&quoteIds.has(d.sourceDocumentId)?d.sourceDocumentId:null};
 });
}
/** Validate native history against its canonical business record, including later payment or cancellation. */
export function assertNativeVersionSource(chain:DocumentVersionChain,source:CommercialDocument):void{
 assertVersionSource(chain.entries[0].document,source);
}
export function assertVersionSource(root:CommercialDocument,source:CommercialDocument):void{
 if(source.id!==root.id||!same(rootFields(root),rootFields(source))||!['FINALIZED','PAID','CANCELLED'].includes(source.status)||!Array.isArray(source.payments)||!root.payments.every(p=>source.payments.some(q=>same(p,q)))||(root.status==='PAID'&&source.status!=='PAID'))throw Error('Original et historique en conflit');
 if(source.type==='FACTURE'){
  if(source.status==='CANCELLED'){if(source.payments.length)throw Error('Facture annulée avec paiement')}
  else if(!recordedInvoiceBalance(source))throw Error('Encaissements incohérents');
 }else if(source.payments.length||source.status==='PAID')throw Error('Encaissement interdit');
}
export type NativeDocumentVersionRegistry={schema:1;chains:DocumentVersionChain[]};
const limit=64*1024*1024;
export function readNativeDocumentVersionRegistry(raw:unknown,documents:readonly CommercialDocument[]):NativeDocumentVersionRegistry{
 if(raw===undefined)return {schema:1,chains:[]};
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='chains,schema')throw Error('Registre documentaire invalide');
 const r=raw as NativeDocumentVersionRegistry;
 if(r.schema!==1||!Array.isArray(r.chains)||r.chains.length>500||new TextEncoder().encode(recordSnapshot(r)).length>limit)throw Error('Registre documentaire trop volumineux ou invalide');
 const refs=new Map<string,CommercialDocument>();
 for(const d of documents){if(refs.has(d.id))throw Error('Documents dupliqués');refs.set(d.id,d)}
 const seen=new Set<string>();
 for(const rawChain of r.chains){
  const chain=readDocumentVersionChain(rawChain),source=refs.get(chain.documentId);
  if(seen.has(chain.documentId)||!source)throw Error('Historique dupliqué ou original absent');
  seen.add(chain.documentId);assertNativeVersionSource(chain,source);
 }
 return structuredClone(r);
}
/** A restore may extend an identical prefix, never overwrite or silently choose a fork. */
export function mergeNativeDocumentVersionRegistries(local:unknown,incoming:unknown,localDocs:readonly CommercialDocument[],incomingDocs:readonly CommercialDocument[],resultDocs:readonly CommercialDocument[]):NativeDocumentVersionRegistry{
 const a=readNativeDocumentVersionRegistry(local,localDocs),b=readNativeDocumentVersionRegistry(incoming,incomingDocs),chains=new Map(a.chains.map(c=>[c.documentId,c]));
 for(const c of b.chains){
  const old=chains.get(c.documentId);
  if(old){
   for(let i=0;i<Math.min(old.entries.length,c.entries.length);i++)if(!same(old.entries[i],c.entries[i]))throw Error('Versions divergentes : restauration refusée');
   if(c.entries.length<=old.entries.length)continue;
  }
  chains.set(c.documentId,c);
 }
 return readNativeDocumentVersionRegistry({schema:1,chains:[...chains.values()].sort((a,b)=>a.documentId<b.documentId?-1:a.documentId>b.documentId?1:0)},resultDocs);
}
/** Until a legacy-extension contract exists, never allow overlapping numbering on the same document. */
export function inspectDocumentVersionCompatibility(documents:readonly CommercialDocument[],legacyRaw:unknown,nativeRaw:unknown){
 const legacy=projectLegacyDocumentTimelines(documents,legacyRaw),native=readNativeDocumentVersionRegistry(nativeRaw,documents),ids=new Set(native.chains.map(c=>c.documentId));
 if(legacy.some(t=>ids.has(t.documentId)&&t.versions.length>1))throw Error('Historique legacy et natif en conflit');
 return {legacy:legacy.filter(t=>!ids.has(t.documentId)),native};
}
