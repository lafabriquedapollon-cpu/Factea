import test from 'node:test';
import assert from 'node:assert/strict';
import {newDocument,defaultCompany,applyPayment} from '../src/domain/documents.ts';
import {ALL_DOCUMENT_TYPES} from '../src/domain/types.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {defaultPresentation} from '../src/domain/presentation.ts';
import {recordSnapshot} from '../src/data/reviewedRecord.ts';
import {invoiceRevisionFields} from '../src/domain/invoiceRevision.ts';
import {appendInvoicePresentation,appendInvoiceRevision,readInvoiceRevisionRegistry,revisionRegistryHead} from '../src/domain/invoiceRevisionRegistry.ts';
import {appendDocumentVersionContinuation,readDocumentVersionContinuation,mergeDocumentVersionContinuations,continuationHead} from '../src/domain/documentVersionContinuation.ts';
const start=new Date('2026-12-01T12:00:00Z'),now=new Date('2026-12-02T12:00:00Z'),issuer=captureIssuer({...defaultCompany(2026),name:'DEMO',address:'Rabat'});
const doc=type=>({...newDocument(type,20,'',start),id:type,number:type+'-2026-001',date:'2026-12-01',status:'FINALIZED',client:'DEMO',object:'Objet',issuerSnapshot:structuredClone(issuer),finalizedAt:start.toISOString(),lines:[{id:'l',designation:'Article',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]});
const p=(hideDate=false)=>({theme:'premium',options:{...defaultPresentation(),hideDate},issuer:structuredClone(issuer)});
const req=(parent=1,patch={},hideDate=true)=>({parent,patch,presentation:p(hideDate),reason:'Revue'});
const add=(c,d,legacy,r=req())=>appendDocumentVersionContinuation(c,[d],legacy,d.id,continuationHead(c),recordSnapshot(d),recordSnapshot(legacy?.histories?.find(h=>h.documentId===d.id)),r,now);
for(const type of ALL_DOCUMENT_TYPES)test('continue existing '+type+' as V2 without inventing V1',()=>{
 const d=doc(type),old=recordSnapshot(d),v2=add(undefined,d,undefined),view=readDocumentVersionContinuation(v2,[d],undefined);
 assert.equal(v2.legacyCount,1);assert.equal(v2.entries[0].version,2);assert.equal(v2.entries[0].parent,1);assert.equal(v2.entries[0].kind,'PRESENTATION');assert.equal(v2.issuerProvenance,'HISTORICAL');assert.equal(view.legacy[0].archive,'UNKNOWN');assert.equal(view.legacy[0].presentation.theme,null);
 const v3=add(v2,d,undefined,req(2,{object:'Révision'}));assert.equal(v3.entries[1].version,3);assert.equal(v3.entries[1].kind,type==='FACTURE'?'RECTIFICATION_PROPOSAL':'COMMERCIAL_REVISION');assert.equal(recordSnapshot(d),old);assert.deepEqual(v3.entries[0],v2.entries[0]);
 assert.throws(()=>add(v2,d,undefined,req(2)),/Aucune modification/);assert.throws(()=>add(v2,d,undefined,req(2,{number:'FORGED'})),/protégé/);
});
test('mixed legacy V1/V2/V3 extends as V4 and preserves correction parent',()=>{
 const d=doc('FACTURE'),ds=[d],empty=readInvoiceRevisionRegistry(undefined,ds),snap=recordSnapshot(d);
 const r=appendInvoiceRevision(empty,ds,d.id,revisionRegistryHead(empty),snap,{fields:{...invoiceRevisionFields(d),object:'Correction'},reason:'Erreur',reference:'BL',distribution:'UNKNOWN',confirmed:true},now);
 const h=appendInvoicePresentation(r,ds,d.id,revisionRegistryHead(r),snap,{hideDate:true,clientBankName:'TEST',reason:'Présentation',confirmed:true},now);
 const old=recordSnapshot(h),v4=add(undefined,d,h,req(2)),view=readDocumentVersionContinuation(v4,ds,h);
 assert.equal(v4.entries[0].version,4);assert.equal(v4.entries[0].kind,'RECTIFICATION_PROPOSAL');assert.equal(v4.entries[0].document.object,'Correction');assert.deepEqual(view.legacy.map(v=>v.version),[1,2,3]);assert.equal(view.legacy[2].presentation.clientBankName,'TEST');assert.equal(recordSnapshot(h),old);
 assert.throws(()=>readDocumentVersionContinuation(v4,ds,r),/Préfixe/);
 const v5=add(v4,d,h,req(3,{},false));assert.equal(v5.entries[1].version,5);assert.equal(v5.entries[1].kind,'PRESENTATION');assert.equal(v5.entries[1].document.object,'Objet');
 const tampered=structuredClone(v5);tampered.entries[0].kind='PRESENTATION';assert.throws(()=>readDocumentVersionContinuation(tampered,ds,h),/Classification/);
});
test('unknown issuer needs explicit confirmation, never marked historical',()=>{
 const d=doc('DEVIS');delete d.issuerSnapshot;
 assert.throws(()=>add(undefined,d,undefined),/Confirmer/);
 const v=add(undefined,d,undefined,{...req(),confirmCurrentIssuer:true});assert.equal(v.issuerProvenance,'CAPTURED_AT_REVIEW');assert.equal(readDocumentVersionContinuation(v,[d],undefined).legacy[0].presentation.issuer,null);
});
test('payment and restore prefix preserve original, reject stale and divergent histories',()=>{
 const d=doc('FACTURE'),v2=add(undefined,d,undefined),v3=add(v2,d,undefined,req(2,{object:'Correction'})),paid=applyPayment(d,{amount:240,date:'2026-12-02',method:'CASH'},now,()=> 'p');
 assert.equal(readDocumentVersionContinuation(v3,[paid],undefined).continuation.entries.length,2);
 assert.throws(()=>appendDocumentVersionContinuation(v3,[d],undefined,d.id,continuationHead(v2),recordSnapshot(d),recordSnapshot(undefined),req(2),now),/Historique/);
 assert.deepEqual(mergeDocumentVersionContinuations(v2,v3,[d],undefined,[d],undefined,[paid],undefined),v3);
 assert.deepEqual(mergeDocumentVersionContinuations(v3,undefined,[d],undefined,[d],undefined,[paid],undefined),v3);
 const fork=add(v2,d,undefined,req(2,{object:'Autre'}));assert.throws(()=>mergeDocumentVersionContinuations(v3,fork,[d],undefined,[d],undefined,[d],undefined),/divergentes/);
});

test('append cannot target a different document even with valid reviewed source',()=>{const d=doc('FACTURE'),other=doc('DEVIS'),v=add(undefined,d,undefined);assert.throws(()=>appendDocumentVersionContinuation(v,[d,other],undefined,other.id,continuationHead(v),recordSnapshot(other),recordSnapshot(undefined),req(2),now),/autre document/)});
