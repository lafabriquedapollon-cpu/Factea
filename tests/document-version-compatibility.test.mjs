import test from 'node:test';
import assert from 'node:assert/strict';
import {newDocument,defaultCompany,applyPayment} from '../src/domain/documents.ts';
import {ALL_DOCUMENT_TYPES} from '../src/domain/types.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {defaultPresentation} from '../src/domain/presentation.ts';
import {recordSnapshot} from '../src/data/reviewedRecord.ts';
import {invoiceRevisionFields} from '../src/domain/invoiceRevision.ts';
import {appendInvoicePresentation,appendInvoiceRevision,readInvoiceRevisionRegistry,revisionRegistryHead} from '../src/domain/invoiceRevisionRegistry.ts';
import {initializeDocumentVersionChain,appendDocumentVersion,documentVersionHead} from '../src/domain/documentVersion.ts';
import {projectLegacyDocumentTimelines,readNativeDocumentVersionRegistry,mergeNativeDocumentVersionRegistries,inspectDocumentVersionCompatibility} from '../src/domain/documentVersionCompatibility.ts';
const start=new Date('2026-12-01T12:00:00Z'),now=new Date('2026-12-02T12:00:00Z'),issuer=captureIssuer({...defaultCompany(2026),name:'DEMO',address:'Rabat'});
const doc=(type,id=type)=>({...newDocument(type,20,'',start),id,number:type+'-'+id+'-001',date:'2026-12-01',status:'FINALIZED',client:'DEMO',object:'Objet',issuerSnapshot:structuredClone(issuer),finalizedAt:start.toISOString(),lines:[{id:'l',designation:'Article',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]});
const p=(hideDate=false)=>({theme:'premium',options:{...defaultPresentation(),hideDate},issuer:structuredClone(issuer)});
const add=(chain,d,reason='Présentation',patch={})=>appendDocumentVersion(chain,d,documentVersionHead(chain),recordSnapshot(d),{parent:1,patch,presentation:p(true),reason},now);
const reg=(...chains)=>({schema:1,chains});
test('legacy projection: five types, unnumbered drafts omitted, historical gaps explicit',()=>{
 const docs=ALL_DOCUMENT_TYPES.map(t=>doc(t));delete docs[0].issuerSnapshot;docs[0].showDateOnPdf=false;
 docs.push({...doc('DEVIS','revision'),sourceDocumentId:'DEVIS'});
 docs.push(newDocument('FACTURE',20,'',start));
 const old=recordSnapshot(docs),views=projectLegacyDocumentTimelines(docs,undefined);
 assert.equal(views.length,6);assert.equal(views[0].versions[0].presentation.hideDate,true);assert.equal(views[0].versions[0].presentation.issuer,null);
 for(const t of views){const v=t.versions[0];assert.equal(v.version,1);assert.equal(v.createdAt,null);assert.equal(v.archive,'UNKNOWN');assert.equal(v.presentation.theme,null);assert.equal(v.provenance,'LEGACY_CURRENT_RECORD')}
 assert.equal(views.at(-1).linkedQuoteSourceId,'DEVIS');assert.notEqual(views.at(-1).documentId,views[0].documentId);assert.equal(recordSnapshot(docs),old);
});
test('legacy mixed chain preserves numbering, semantics, actual render base and review proof',()=>{
 const d=doc('FACTURE'),docs=[d],source=recordSnapshot(d),empty=readInvoiceRevisionRegistry(undefined,docs);
 const r=appendInvoiceRevision(empty,docs,d.id,revisionRegistryHead(empty),source,{fields:{...invoiceRevisionFields(d),object:'Objet corrigé'},reason:'Erreur',reference:'BL-TEST',distribution:'UNKNOWN',confirmed:true},now);
 const mixed=appendInvoicePresentation(r,docs,d.id,revisionRegistryHead(r),source,{hideDate:true,clientBankName:'BANQUE TEST',reason:'Présentation',confirmed:true},now);
 const before=recordSnapshot(mixed),v=projectLegacyDocumentTimelines(docs,mixed)[0].versions;
 assert.deepEqual(v.map(x=>[x.version,x.kind]),[[1,'ORIGINAL'],[2,'RECTIFICATION_PROPOSAL'],[3,'PRESENTATION']]);assert.equal(v[1].document.object,'Objet corrigé');assert.equal(v[1].proposal.canActivate,false);assert.equal(v[1].proposal.reference,'BL-TEST');assert.equal(v[2].document.object,'Objet');assert.equal(v[2].presentation.clientBankName,'BANQUE TEST');assert.equal(v[2].presentation.hideDate,true);assert(v.every(x=>x.parent===null&&x.renderBaseVersion===1&&x.archive==='UNKNOWN'&&x.presentation.theme===null));assert.equal(recordSnapshot(mixed),before);
 const native=initializeDocumentVersionChain(d,p());assert.throws(()=>inspectDocumentVersionCompatibility(docs,mixed,reg(native)),/conflit/);
 const broken=structuredClone(mixed);broken.histories[0].entries[1].version=7;assert.throws(()=>projectLegacyDocumentTimelines(docs,broken));
});
test('native registry restores only identical prefixes across five document types',()=>{
 const docs=ALL_DOCUMENT_TYPES.map(t=>doc(t)),roots=docs.map(d=>initializeDocumentVersionChain(d,p())),full=roots.map((c,i)=>add(c,docs[i]));
 const expected=readNativeDocumentVersionRegistry(reg(...full),docs);
 const merged=mergeNativeDocumentVersionRegistries(reg(...roots),reg(...full),docs,docs,docs);
 const sort=r=>r.chains.slice().sort((a,b)=>a.documentId<b.documentId?-1:1);
 assert.deepEqual(sort(merged),sort(expected));assert.deepEqual(sort(mergeNativeDocumentVersionRegistries(reg(...full),undefined,docs,docs,docs)),sort(expected));
 assert.throws(()=>mergeNativeDocumentVersionRegistries(reg(full[0]),reg(add(roots[0],docs[0],'Divergence')),docs,docs,docs),/divergentes/);
 assert.throws(()=>readNativeDocumentVersionRegistry(reg(full[0],full[0]),docs));assert.throws(()=>readNativeDocumentVersionRegistry(reg(full[0]),[]));
 assert.throws(()=>mergeNativeDocumentVersionRegistries(reg(...roots),undefined,docs,docs,docs.slice(1)));
 const projected=inspectDocumentVersionCompatibility(docs,undefined,reg(full[0]));assert.equal(projected.native.chains.length,1);assert.equal(projected.legacy.length,4);
});
test('native source checks accept legitimate payments and cancellation, reject changed business content',()=>{
 const d=doc('FACTURE'),root=initializeDocumentVersionChain(d,p()),paid=applyPayment(d,{amount:240,date:'2026-12-02',method:'CASH'},now,()=> 'payment');
 assert.equal(readNativeDocumentVersionRegistry(reg(root),[paid]).chains.length,1);
 assert.equal(readNativeDocumentVersionRegistry(reg(root),[{...d,status:'CANCELLED',cancelledAt:now.toISOString(),updatedAt:now.toISOString()}]).chains.length,1);
 assert.throws(()=>readNativeDocumentVersionRegistry(reg(root),[{...d,object:'Changed'}]));assert.throws(()=>readNativeDocumentVersionRegistry(reg(root),[{...paid,status:'CANCELLED'}]));
 assert.throws(()=>readNativeDocumentVersionRegistry(reg(root),[{...d,status:'PAID'}]));
});
