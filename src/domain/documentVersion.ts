import type {CommercialDocument,DocumentType,IssuerSnapshot,Status} from './types.ts';
import {ALL_DOCUMENT_TYPES} from './types.ts';
import {validateDocument,recordedInvoiceBalance,showDate} from './documents.ts';
import {validateIssuerSnapshot} from './issuer.ts';
import {assertProformaDocumentWrite} from './proforma.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {THEME_IDS} from '../pdf/themes.ts';
import type {ThemeId} from '../pdf/themes.ts';
import type {PresentationOptions} from './presentation.ts';

/** U1a pure contract, not a database writer or issuance service. */
export type VersionKind='ORIGINAL'|'PRESENTATION'|'COMMERCIAL_REVISION'|'RECTIFICATION_PROPOSAL';
export type DocumentActionPolicy={editDraft:boolean;createVersion:boolean;viewVersions:boolean;commercialRevision:boolean;rectificationProposal:boolean;activateRevision:false};
export function documentActionPolicy(type:DocumentType,status:Status):DocumentActionPolicy{
 if(!ALL_DOCUMENT_TYPES.includes(type)||!['DRAFT','FINALIZED','PAID','CANCELLED'].includes(status)||(status==='PAID'&&type!=='FACTURE'))throw Error('Type ou statut incompatible');
 const createVersion=status==='FINALIZED'||status==='PAID';
 return {editDraft:status==='DRAFT',createVersion,viewVersions:status!=='DRAFT',commercialRevision:createVersion&&type!=='FACTURE',rectificationProposal:createVersion&&type==='FACTURE',activateRevision:false};
}
export type FrozenPresentation={theme:ThemeId;options:PresentationOptions;issuer:IssuerSnapshot};
export type DocumentVersion={version:number;parent:number|null;kind:VersionKind;document:CommercialDocument;presentation:FrozenPresentation;reason:string;createdAt:string;archive:'NOT_ARCHIVED'};
export type DocumentVersionChain={schema:1;documentId:string;entries:DocumentVersion[]};
const same=(a:unknown,b:unknown)=>recordSnapshot(a)===recordSnapshot(b);
const exact=(x:unknown,keys:readonly string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===[...keys].sort().join(',');
const iso=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const text=(s:unknown,max:number):s is string=>typeof s==='string'&&s.length<=max;
const assert=(ok:unknown,message:string)=>{if(!ok)throw Error(message)};
const MAX_ENTRIES=100,MAX_BYTES=16*1024*1024;
const editableFields=['date','client','clientId','clientAddress','clientIce','clientIfNumber','object','objectMarks','lines','globalDiscountPercent','dueDate','blShowPrices','proformaTerms'] as const;
export type DocumentContentPatch=Partial<Pick<CommercialDocument,typeof editableFields[number]>>;
const contentOf=(d:CommercialDocument)=>Object.fromEntries(editableFields.map(k=>[k,d[k]]));
const fixed=(d:CommercialDocument)=>Object.fromEntries(Object.entries(d).filter(([k])=>!editableFields.includes(k as typeof editableFields[number])));
const immutableRoot=(d:CommercialDocument)=>{const {status,payments,paymentMethod,updatedAt,paidAt,cancelledAt,...root}=d;return root};
export function validateVersionDocument(d:CommercialDocument,proposal=false){
 assert(d&&typeof d==='object'&&typeof d.id==='string'&&!!d.id&&typeof d.number==='string'&&!!d.number.trim(),'Document numéroté requis');
 assert(documentActionPolicy(d.type,d.status).createVersion,'Document non modifiable');
 assert(iso(d.createdAt)&&iso(d.finalizedAt)&&iso(d.updatedAt)&&d.createdAt<=d.finalizedAt&&d.finalizedAt<=d.updatedAt,'Chronologie invalide');
 assert(typeof d.showDateOnPdf==='boolean'&&typeof d.blShowPrices==='boolean'&&Array.isArray(d.lines)&&Array.isArray(d.payments),'Document incomplet');
 assert(d.lines.every(l=>typeof l.id==='string'&&!!l.id)&&new Set(d.lines.map(l=>l.id)).size===d.lines.length,'Articles dupliqués');
 const errors=validateDocument(d);assert(!errors.length,errors[0]??'Document invalide');
 assertProformaDocumentWrite(d);
 if(d.type==='FACTURE'){if(!proposal)assert(recordedInvoiceBalance(d),'Facture incohérente');}
 else assert(!d.payments.length&&d.status!=='PAID'&&!d.paidAt,'Encaissement interdit');
 if(d.issuerSnapshot)validateIssuerSnapshot(d.issuerSnapshot);
}
export function validateFrozenPresentation(p:FrozenPresentation){
 assert(exact(p,['theme','options','issuer'])&&THEME_IDS.includes(p.theme),'Présentation ou modèle invalide');
 validateIssuerSnapshot(p.issuer);
 const o=p.options;
 assert(exact(o,['observations','text','bank','bankName','bankConfirmed','clientBankName','rib','ice','position','hideDate']),'Options incomplètes');
 assert([o.observations,o.bank,o.bankConfirmed,o.rib,o.ice,o.hideDate].every(v=>typeof v==='boolean')&&['above','below'].includes(o.position),'Options invalides');
 const printable=(v:unknown,max:number,multi=false)=>text(v,max)&&!(/[^\x20-\x7e\xa0-\xff\u0152\u0153\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac\n]/u.test(v))&&(multi||!v.includes('\n'));
 assert(printable(o.text,1000,true)&&printable(o.bankName,120)&&printable(o.clientBankName,120),'Texte de présentation invalide');
 assert(o.observations?!!o.text.trim()&&o.text.split('\n').length<=12:o.text==='','Observations incohérentes');
 assert(o.clientBankName===o.clientBankName.trim(),'Banque client non normalisée');
 const identity=p.issuer.identity;
 if(o.bank){
  if(identity.bankName.trim())assert(o.bankName===''&&!o.bankConfirmed,'Banque historique non remplaçable');
  else assert(o.bankConfirmed&&!!o.bankName.trim(),'Banque manuelle à confirmer');
 }else assert(o.bankName===''&&!o.bankConfirmed,'Banque non sélectionnée');
 if(o.rib)assert(identity.rib.trim(),'RIB historique absent');
 if(o.ice)assert(identity.ice.trim(),'ICE historique absent');
}
function budget(chain:DocumentVersionChain){assert(new TextEncoder().encode(recordSnapshot(chain)).length<=MAX_BYTES,'Historique trop volumineux')}
export function classifyVersion(parent:Pick<DocumentVersion,'kind'|'document'|'presentation'>,d:CommercialDocument,p:FrozenPresentation):VersionKind{
 const changed=!same(contentOf(parent.document),contentOf(d));
 assert(changed||!same(parent.presentation,p),'Aucune modification');
 if(parent.kind==='RECTIFICATION_PROPOSAL'||changed&&d.type==='FACTURE')return 'RECTIFICATION_PROPOSAL';
 if(parent.kind==='COMMERCIAL_REVISION'||changed)return 'COMMERCIAL_REVISION';
 return 'PRESENTATION';
}
export const documentVersionHead=(chain:DocumentVersionChain)=>recordSnapshot(chain);
export function readDocumentVersionChain(raw:DocumentVersionChain):DocumentVersionChain{
 assert(exact(raw,['schema','documentId','entries'])&&raw.schema===1&&Array.isArray(raw.entries)&&raw.entries.length>=1&&raw.entries.length<=MAX_ENTRIES,'Chaîne invalide');
 budget(raw);
 const root=raw.entries[0];
 for(let i=0;i<raw.entries.length;i++){
  const e=raw.entries[i];
  assert(exact(e,['version','parent','kind','document','presentation','reason','createdAt','archive'])&&e.version===i+1&&e.archive==='NOT_ARCHIVED'&&iso(e.createdAt)&&text(e.reason,500)&&!!e.reason.trim(),'Version invalide');
  validateVersionDocument(e.document,e.kind==='RECTIFICATION_PROPOSAL');validateFrozenPresentation(e.presentation);
  assert(e.document.id===raw.documentId&&same(fixed(e.document),fixed(root.document)),'Identité ou état protégé modifié');
  assert(same(e.presentation.issuer,root.presentation.issuer),'Identité émetteur modifiée');
  assert(e.createdAt>=e.document.finalizedAt&&(i===0||e.createdAt>=raw.entries[i-1].createdAt),'Ordre temporel invalide');
  if(i===0){
   assert(e.parent===null&&e.kind==='ORIGINAL'&&e.createdAt===e.document.finalizedAt&&!!e.document.issuerSnapshot&&same(e.presentation.issuer,e.document.issuerSnapshot),'Original incomplet');
   assert(e.presentation.options.hideDate===!showDate(e.document),'Visibilité originale incohérente');
  }else{
   assert(Number.isSafeInteger(e.parent)&&e.parent!==null&&e.parent>=1&&e.parent<=i,'Parent invalide');
   assert(e.kind===classifyVersion(raw.entries[e.parent!-1],e.document,e.presentation),'Classification incohérente');
  }
 }
 return structuredClone(raw);
}
/** Call only during future issuance transaction, with actual issuance configuration. Never use to claim a legacy PDF was archived. */
export function initializeDocumentVersionChain(document:CommercialDocument,presentation:FrozenPresentation):DocumentVersionChain{
 const root:DocumentVersion={version:1,parent:null,kind:'ORIGINAL',document:structuredClone(document),presentation:structuredClone(presentation),reason:'Finalisation originale',createdAt:document.finalizedAt,archive:'NOT_ARCHIVED'};
 return readDocumentVersionChain({schema:1,documentId:document.id,entries:[root]});
}
export type AppendDocumentVersionRequest={parent:number;patch:DocumentContentPatch;presentation:FrozenPresentation;reason:string};
export function applyVersionContentPatch(parent:CommercialDocument,patch:DocumentContentPatch):CommercialDocument{
 assert(patch&&typeof patch==='object'&&!Array.isArray(patch)&&Object.keys(patch).every(k=>editableFields.includes(k as typeof editableFields[number])),'Champ protégé');
 return {...structuredClone(parent),...structuredClone(patch)};
}
export const versionContentEqual=(a:CommercialDocument,b:CommercialDocument)=>same(contentOf(a),contentOf(b));
export const versionFixedEqual=(a:CommercialDocument,b:CommercialDocument)=>same(fixed(a),fixed(b));
export function appendDocumentVersion(chain:DocumentVersionChain,current:CommercialDocument,expectedHead:string,expectedCurrent:string,request:AppendDocumentVersionRequest,now:Date):DocumentVersionChain{
 const verified=readDocumentVersionChain(chain);
 assert(documentVersionHead(verified)===expectedHead&&recordSnapshot(current)===expectedCurrent,'Document ou historique modifié');
 validateVersionDocument(current);
 const root=verified.entries[0];
 assert(same(immutableRoot(current),immutableRoot(root.document))&&root.document.payments.every(p=>current.payments.some(q=>same(p,q)))&&(root.document.status!=='PAID'||current.status==='PAID'),'Original en conflit');
 assert(exact(request,['parent','patch','presentation','reason'])&&Number.isSafeInteger(request.parent)&&request.parent>=1&&request.parent<=verified.entries.length&&text(request.reason,500)&&!!request.reason.trim(),'Demande invalide');
 assert(request.patch&&typeof request.patch==='object'&&!Array.isArray(request.patch)&&Object.keys(request.patch).every(k=>editableFields.includes(k as typeof editableFields[number])),'Champ protégé');
 assert(verified.entries.length<MAX_ENTRIES&&Number.isFinite(now.getTime()),'Limite de versions ou date invalide');
 const parent=verified.entries[request.parent-1],document=applyVersionContentPatch(parent.document,request.patch);
 const entry:DocumentVersion={version:verified.entries.length+1,parent:parent.version,kind:classifyVersion(parent,document,request.presentation),document,presentation:structuredClone(request.presentation),reason:request.reason.trim(),createdAt:now.toISOString(),archive:'NOT_ARCHIVED'};
 return readDocumentVersionChain({...verified,entries:[...verified.entries,entry]});
}
