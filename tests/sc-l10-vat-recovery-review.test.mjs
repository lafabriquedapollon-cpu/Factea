import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewVatRecovery} from '../labs/smart-calculator-l10/vat-recovery-review.mjs';
const sample=()=>({version:1,edition:'CGI_2026_ART_104',eventDate:'2026-12-01',reviewedOn:'2026-12-09',purchaseKind:'DOMESTIC_PAID_INVOICE',purchaseReference:'Synthetic invoice',paymentReference:'Synthetic payment',vatMinor:'220500',paidVatMinor:'220500',operatingPurchase:true,exclusionsReviewed:true,paymentReviewed:true,beneficiaryReviewed:true,activity:'MIXED_EXISTING',turnover:{year:2025,reference:'Synthetic reviewed 2025 turnover under 2026 classification',classificationReviewed:true,complete:true,taxableIncludingVatMinor:'600000',art92and94IncludingTheoreticalVatMinor:'200000',art91Minor:'100000',outsideScopeMinor:'100000'}});
test('article 104 prior year turnover includes actual and theoretical VAT, exact 4/5',()=>{
 const s=sample(),before=JSON.stringify(s),r=reviewVatRecovery(s);
 assert.deepEqual(r.prorata,{numerator:'4',denominator:'5'});
 assert.equal(r.potentialDeductionMinor,'176400');assert.equal(r.nonRecoverableScenarioMinor,'44100');
 assert.equal(r.automaticRefundMinor,'0');assert.equal(r.legalEntitlement,'NOT_VERIFIED');assert.equal(r.sourceAuthenticity,'NOT_VERIFIED');assert.equal(JSON.stringify(s),before);
});
test('direct import with same justified tax has same conditional arithmetic',()=>{
 const s=sample();s.purchaseKind='DIRECT_IMPORT_PAID';assert.equal(reviewVatRecovery(s).potentialDeductionMinor,'176400');
});
test('full or absent declared entitlement does not imply actual refund',()=>{
 for(const [activity,amount] of [['FULL_RIGHT_DECLARED','220500'],['NO_RIGHT_DECLARED','0']]){
  const s=sample();s.activity=activity;s.turnover=null;const r=reviewVatRecovery(s);assert.equal(r.potentialDeductionMinor,amount);assert.equal(r.automaticRefundMinor,'0');
 }
});
test('exact repeating ratio and cent tie under explicit simulation convention',()=>{
 const s=sample();s.turnover.taxableIncludingVatMinor='1';s.turnover.art92and94IncludingTheoreticalVatMinor='0';s.turnover.art91Minor='2';s.turnover.outsideScopeMinor='0';s.vatMinor=s.paidVatMinor='100';let r=reviewVatRecovery(s);assert.deepEqual(r.prorata,{numerator:'1',denominator:'3'});assert.equal(r.potentialDeductionMinor,'33');
 s.turnover.art91Minor='1';s.vatMinor=s.paidVatMinor='1';r=reviewVatRecovery(s);assert.equal(r.potentialDeductionMinor,'1');
});
test('missing review, partially paid tax and unsupported purchase/activity refuse',()=>{
 for(const k of ['operatingPurchase','exclusionsReviewed','paymentReviewed','beneficiaryReviewed']){const s=sample();s[k]=false;assert.throws(()=>reviewVatRecovery(s),/EVIDENCE_REVIEW/);}
 for(const [k,v,err] of [['paidVatMinor','100',/FULL_PAYMENT_ONLY/],['purchaseKind','CAPITAL_ASSET',/SCOPE/],['activity','NEW_BUSINESS',/ACTIVITY_SCOPE/],['paymentReference','',/TEXT/]]){const s=sample();s[k]=v;assert.throws(()=>reviewVatRecovery(s),err);}
});
test('wrong turnover year, incomplete classification, zero denominator and future review refuse',()=>{
 for(const [k,v] of [['year',2026],['complete',false],['classificationReviewed',false]]){const s=sample();s.turnover[k]=v;assert.throws(()=>reviewVatRecovery(s),/TURNOVER_REVIEW/);}
 const s=sample();for(const k of ['taxableIncludingVatMinor','art92and94IncludingTheoreticalVatMinor','art91Minor','outsideScopeMinor'])s.turnover[k]='0';assert.throws(()=>reviewVatRecovery(s),/ZERO_TURNOVER/);
 const f=sample();f.reviewedOn='2026-12-10';assert.throws(()=>reviewVatRecovery(f),/DATE/);
});
test('invalid money and inconsistent turnover scope refuse',()=>{
 for(const v of ['-1','01','1.5','1e3']){const s=sample();s.vatMinor=v;assert.throws(()=>reviewVatRecovery(s),/MINOR/);}
 const s=sample();s.activity='FULL_RIGHT_DECLARED';assert.throws(()=>reviewVatRecovery(s),/TURNOVER_SCOPE/);
});
