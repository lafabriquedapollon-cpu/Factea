import test from 'node:test';import assert from 'node:assert/strict';
import {newDocument,defaultCompany,applyPayment,recordedInvoiceBalance} from '../src/domain/documents.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {invoiceRevisionFields,reviewInvoiceRevision} from '../src/domain/invoiceRevision.ts';
import {recordSnapshot} from '../src/data/reviewedRecord.ts';
import {initializeCompanyPolicy,changeCompanyPolicy} from '../src/domain/osCompanyPermissions.ts';
import {rehearseCommandAuthorization} from '../src/domain/osCompanyCommandPolicy.ts';
import {evaluateLabCommand} from '../labs/os-license-qualification/command-map.mjs';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
const now=new Date('2026-12-13T12:00:00Z'),a='11111111-1111-4111-8111-111111111111',owner='33333333-3333-4333-8333-333333333333',member='44444444-4444-4444-8444-444444444444';
const source={...newDocument('FACTURE',20,'',now),date:'2026-12-03',number:'F-2026-001',status:'FINALIZED',client:'DEMO',object:'Objet',dueDate:'2026-12-31',finalizedAt:new Date('2026-12-03T12:00:00Z').toISOString(),issuerSnapshot:captureIssuer({...defaultCompany(),name:'DEMO'}),lines:[{id:'l',designation:'Article',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]};
const base=initializeCompanyPolicy(a,owner,now.toISOString()),ctx=(p,actorId=owner)=>({companyId:a,actorId,revision:p.revision});
const approvedCatalogue=Object.fromEntries(OS_MODULE_IDS.map(m=>[m,'PREMIUM']));
const noLicence={policy:base,context:ctx(base),approvedCatalogue,safetyAllowed:true,existingDataOnly:true,trustedNow:undefined};
const payment={amount:100,date:'2026-12-13',method:'CASH'};
const proposal={fields:{...invoiceRevisionFields(source),object:'Objet corrigé'},reason:'Erreur de saisie',reference:'BL-DEMO',distribution:'UNKNOWN',confirmed:true};
// Domain rehearsal only, no persistence, paywall, or new commercial exemption.
// Verify protected read/export decision independently from the candidate write boundaries.
test('existing invoice consultation/export survives absent licence; fresh issue and ambiguous writes remain gated',()=>{
 const snapshot=recordSnapshot(source);
 for(const command of ['commercial.read','commercial.pdf.export','company.backup','company.restore'])assert.equal(evaluateLabCommand({...noLicence,command}).allowed,true);
 assert.equal(evaluateLabCommand({...noLicence,command:'commercial.finalize'}).allowed,false);
 for(const command of ['commercial.lifecycle.write','commercial.payment.write','commercial.version.write','commercial.pdf.archive','company.settings','assistant.read'])assert.equal(evaluateLabCommand({...noLicence,command}).reason,'REVIEW_REQUIRED');
 assert.equal(recordSnapshot(source),snapshot);
});
test('candidate payment continuity uses existing domain guards; no overpayment, future receipt, or changed number',()=>{
 const snapshot=recordSnapshot(source),paid=applyPayment(source,payment,now,()=> 'payment-1');
 assert.equal(paid.id,source.id);assert.equal(paid.number,source.number);assert.deepEqual(paid.lines,source.lines);assert.equal(recordedInvoiceBalance(paid).remaining,14000);
 assert.throws(()=>applyPayment(source,{...payment,amount:240.01},now));assert.throws(()=>applyPayment(source,{...payment,date:'2026-12-14'},now));assert.throws(()=>applyPayment({...source,status:'DRAFT'},payment,now));
 assert.equal(recordSnapshot(source),snapshot);
});
test('candidate correction review preserves original and cannot issue or activate; stale review refused',()=>{
 const snapshot=recordSnapshot(source),review=reviewInvoiceRevision(source,snapshot,proposal,now,'2026-12-13');
 assert.equal(review.sourceId,source.id);assert.equal(review.sourceNumber,source.number);assert.equal(review.canIssue,false);assert.equal(review.canActivate,false);
 assert.throws(()=>reviewInvoiceRevision({...source,updatedAt:'changed'},snapshot,proposal,now,'2026-12-13'));assert.throws(()=>reviewInvoiceRevision(source,snapshot,{...proposal,confirmed:false},now,'2026-12-13'));assert.equal(recordSnapshot(source),snapshot);
});
test('proposed continuity must not remove finance write or export permission',()=>{
 const p=changeCompanyPolicy(base,a,owner,0,{kind:'SET_GRANTS',subject:member,grants:[{module:'commercial',actions:['READ','WRITE']}]},now.toISOString(),true);
 assert.equal(rehearseCommandAuthorization(p,ctx(p,member),'commercial.payment.write'),false);
 assert.equal(rehearseCommandAuthorization(p,ctx(p,member),'commercial.version.write'),true);
 assert.equal(evaluateLabCommand({...noLicence,policy:p,context:ctx(p,member),command:'commercial.pdf.export'}).allowed,false);
 assert.equal(evaluateLabCommand({...noLicence,policy:p,context:ctx(p,member),command:'company.restore'}).allowed,false);
});
