import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL_DOCUMENT_TYPES} from '../src/domain/types.ts';
import {newDocument,defaultCompany,applyPayment} from '../src/domain/documents.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {defaultPresentation} from '../src/domain/presentation.ts';
import {recordSnapshot} from '../src/data/reviewedRecord.ts';
import {documentActionPolicy,initializeDocumentVersionChain,appendDocumentVersion,readDocumentVersionChain,documentVersionHead} from '../src/domain/documentVersion.ts';
const start=new Date('2026-12-01T12:00:00Z'),now=new Date('2026-12-02T12:00:00Z');
const company={...defaultCompany(2026),name:'DEMO',address:'Rabat',bankName:'Banque historique',rib:'RIB TEST',ice:'ICE TEST'},issuer=captureIssuer(company);
const make=type=>({...newDocument(type,20,'',start),id:type+'-demo',number:type+'-2026-001',date:'2026-12-01',status:'FINALIZED',client:'DEMO',object:'Objet',issuerSnapshot:issuer,finalizedAt:start.toISOString(),lines:[{id:'l',designation:'Article',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]});
const p=(options={},theme='premium')=>({theme,options:{...defaultPresentation(),...options},issuer:structuredClone(issuer)});
const append=(chain,d,request)=>appendDocumentVersion(chain,d,documentVersionHead(chain),recordSnapshot(d),request,now);
test('U0 matrix: five types, four statuses, only invoices can be paid',()=>{
 for(const type of ALL_DOCUMENT_TYPES){
 assert.deepEqual(documentActionPolicy(type,'DRAFT'),{editDraft:true,createVersion:false,viewVersions:false,commercialRevision:false,rectificationProposal:false,activateRevision:false});
 const f=documentActionPolicy(type,'FINALIZED');assert(f.createVersion&&f.viewVersions&&!f.editDraft&&!f.activateRevision);assert.equal(f.rectificationProposal,type==='FACTURE');assert.equal(f.commercialRevision,type!=='FACTURE');
 assert(!documentActionPolicy(type,'CANCELLED').createVersion);
 if(type==='FACTURE')assert(documentActionPolicy(type,'PAID').rectificationProposal);else assert.throws(()=>documentActionPolicy(type,'PAID'));
 }
 assert.throws(()=>documentActionPolicy('OTHER','DRAFT'));assert.throws(()=>documentActionPolicy('FACTURE','OTHER'));
});
for(const type of ALL_DOCUMENT_TYPES)test(type+' universal V1/V2/V3 immutable snapshots, no-op, explicit parent',()=>{
 const d=make(type),frozen=recordSnapshot(d),v1=initializeDocumentVersionChain(d,p()),head=documentVersionHead(v1);
 const request={parent:1,patch:{},presentation:p({hideDate:true,clientBankName:'BANQUE TEST',observations:true,text:'Remarque'},'atlas'),reason:'Présentation'};
 const v2=append(v1,d,request);assert.equal(v2.entries[1].kind,'PRESENTATION');assert.equal(v2.entries[1].document.date,d.date);assert.equal(v2.entries[1].presentation.theme,'atlas');assert.equal(v2.entries[1].archive,'NOT_ARCHIVED');
 const v3=append(v2,d,{...request,parent:2,patch:{object:'Objet révisé'},reason:'Révision'});assert.equal(v3.entries[2].kind,type==='FACTURE'?'RECTIFICATION_PROPOSAL':'COMMERCIAL_REVISION');
 const v4=append(v3,d,{parent:3,patch:{},presentation:p({hideDate:false}),reason:'Nouvelle présentation'});assert.equal(v4.entries[3].kind,v3.entries[2].kind);assert.equal(v4.entries[3].document.object,'Objet révisé');
 const v5=append(v4,d,{parent:1,patch:{},presentation:p({},'original'),reason:'Repartir de V1'});assert.equal(v5.entries[4].parent,1);assert.equal(v5.entries[4].kind,'PRESENTATION');assert.equal(v5.entries[4].document.object,d.object);
 assert.equal(recordSnapshot(d),frozen);assert.equal(documentVersionHead(v1),head);assert.deepEqual(v5.entries.slice(0,4),v4.entries);assert.deepEqual(readDocumentVersionChain(v5),v5);
 assert.throws(()=>append(v2,d,{...request,parent:2}),/Aucune modification/);assert.throws(()=>appendDocumentVersion(v2,d,head,recordSnapshot(d),request,now),/modifié/);
 for(const patch of [{number:'NEW'},{id:'NEW'},{payments:[]},{status:'DRAFT'},{showDateOnPdf:false},{issuerSnapshot:issuer},{sourceDocumentId:'x'},{date:''}])assert.throws(()=>append(v1,d,{...request,patch}));
 request.presentation.options.text='Altération externe';assert.equal(v2.entries[1].presentation.options.text,'Remarque');
});
test('legacy unknown theme/identity not invented; original visibility respected',()=>{
 const d=make('DEVIS');d.showDateOnPdf=false;assert.throws(()=>initializeDocumentVersionChain(d,p()));assert.equal(initializeDocumentVersionChain(d,p({hideDate:true})).entries[0].version,1);
 delete d.issuerSnapshot;assert.throws(()=>initializeDocumentVersionChain(d,p({hideDate:true})));
});
test('payment after issuance preserves source; proposal never changes balances or activates',()=>{
 const d=make('FACTURE'),v1=initializeDocumentVersionChain(d,p()),paid=applyPayment(d,{amount:240,date:'2026-12-02',method:'CASH'},now,()=> 'payment');
 const v2=append(v1,paid,{parent:1,patch:{lines:d.lines.map(l=>({...l,quantity:3}))},presentation:p(),reason:'Proposition'});assert.equal(v2.entries[1].kind,'RECTIFICATION_PROPOSAL');assert.equal(paid.status,'PAID');assert.equal(paid.payments[0].amount,240);assert.equal(d.lines[0].quantity,2);
 assert.throws(()=>append(v1,{...paid,status:'CANCELLED'},{parent:1,patch:{},presentation:p({hideDate:true}),reason:'Test'}));
});
test('reject tampered chain and invalid presentation',()=>{
 const d=make('FACTURE'),v1=initializeDocumentVersionChain(d,p()),r={parent:1,patch:{},presentation:p({hideDate:true}),reason:'Test'};
 const v2=append(v1,d,r);
 for(const mutate of [x=>x.entries[1].kind='ORIGINAL',x=>x.entries[1].parent=2,x=>x.entries[1].archive='ARCHIVED',x=>x.entries[1].document.number='OTHER',x=>x.entries[1].presentation.issuer.identity.name='OTHER',x=>x.entries[1].createdAt='2025-01-01T00:00:00Z']){const x=structuredClone(v2);mutate(x);assert.throws(()=>readDocumentVersionChain(x))}
 for(const presentation of [p({text:'Non activé'}),p({clientBankName:'X\nY'}),p({bank:true,bankName:'Autre banque'}),p({hideDate:true},'unknown')])assert.throws(()=>append(v1,d,{...r,presentation}));
});
