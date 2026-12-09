// Public-source documentary benchmark; invented inputs, fixed expected arithmetic, not a blind holdout.
// No tariff is selected by the index. No source authenticity, refund, or legal admission is inferred.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reconcileImportBasis} from '../labs/smart-calculator-l10/import-basis-review.mjs';
import {reviewVatRecovery} from '../labs/smart-calculator-l10/vat-recovery-review.mjs';
const index=JSON.parse(readFileSync(new URL('../labs/smart-calculator-l10/fiscal-reference-index.v1.json',import.meta.url),'utf8'));
const date='2026-12-09',policy={currency:'MAD',scale:2,mode:'HALF_AWAY'};
const a=(id,value)=>({kind:'MANUAL',id,value,validFrom:'2026-01-01',validThrough:date,evidence:'Synthetic public-source scenario',reviewId:'publicBenchV1'});
const charge=(evidenceId,kind,basis,value,includedInVatBase)=>({evidenceId,kind,basis,parameter:a(evidenceId+'Rate',value),includedInVatBase});
const sample=(rate='0.2')=>({version:1,asOf:date,policy,origin:'FICTITIOUS',regime:'FICTITIOUS',hsCode:'123456',valuationEvidence:'Synthetic declaration',customsComponents:[{evidenceId:'lot',currency:'USD',amount:'1000',customsFx:a('cf','10'),paymentFx:a('pf','9.5')}],charges:[charge('duty','DUTY','VALUE','0.1',true),charge('entryTax','OTHER_TAX','FIXED','25',true),charge('bank','BANK','FIXED','50',false)],vatRate:a('vat',rate),recovery:a('recovery','0'),paymentDate:date});
const evidence=()=>({version:1,referenceEdition:'CGI_2026_ART_121',declarationReference:'Synthetic declaration',reviewedOn:date,eventDate:date,origin:'FICTITIOUS',regime:'FICTITIOUS',hsCode:'123456',customsValueMinor:'1000000',entryTaxesComplete:true,valuationReconciled:true,outsideCostsReviewed:true,entryTaxes:[{evidenceId:'duty',sourceLine:'Line 1',kind:'DUTY',minor:'100000'},{evidenceId:'entryTax',sourceLine:'Line 2',kind:'OTHER_TAX',minor:'2500'}]});
const recovery=(vatMinor)=>({version:1,edition:'CGI_2026_ART_104',eventDate:date,reviewedOn:date,purchaseKind:'DIRECT_IMPORT_PAID',purchaseReference:'Synthetic declaration',paymentReference:'Synthetic payment',vatMinor,paidVatMinor:vatMinor,operatingPurchase:true,exclusionsReviewed:true,paymentReviewed:true,beneficiaryReviewed:true,activity:'MIXED_EXISTING',turnover:{year:2025,reference:'Synthetic reviewed classification',classificationReviewed:true,complete:true,taxableIncludingVatMinor:'450000',art92and94IncludingTheoreticalVatMinor:'150000',art91Minor:'250000',outsideScopeMinor:'150000'}});
function run(rate,activity='MIXED_EXISTING'){
 const basis=reconcileImportBasis(sample(rate),evidence()),r=recovery(basis.calculation.vatMinor);
 if(activity!=='MIXED_EXISTING'){r.activity=activity;r.turnover=null;}
 const vat=reviewVatRecovery(r);
 assert.equal(basis.sourceAuthenticity,'NOT_VERIFIED');assert.equal(basis.legalApplicability,'NOT_VERIFIED');
 assert.equal(vat.sourceAuthenticity,'NOT_VERIFIED');assert.equal(vat.legalEntitlement,'NOT_VERIFIED');
 assert.equal(basis.calculation.recoverableMinor,'0');assert.equal(basis.calculation.automaticRecoveryCashMinor,'0');
 assert.equal(vat.automaticRefundMinor,'0');
 return [basis.vatBaseMinor,basis.calculation.vatMinor,basis.calculation.cashOutMinor,vat.potentialDeductionMinor,vat.nonRecoverableScenarioMinor];
}
test('public fiscal index v1 is documentary only, source limitations explicit and locators resolvable',()=>{
 assert.equal(index.schemaVersion,1);assert.equal(index.edition,'MA-CGI-2026-LAB-v1');assert.equal(index.status,'DOCUMENTARY_INDEX_ONLY');
 assert.equal(index.admission,'HOLD');assert.equal(index.execution,'DISABLED');assert.deepEqual(index.usableRates,[]);
 assert.equal(index.consolidation,'NOT_VERIFIED');assert.equal(index.sourceAuthentication,'NOT_VERIFIED');
 assert.deepEqual(index.eventWindow,{from:'2026-01-01',through:date});
 const ids=new Set(index.sources.map(s=>s.id));assert.equal(ids.size,index.sources.length);
 for(const s of index.sources){assert.equal(s.binarySha256,null);assert.equal(s.visualVerification,false);assert.match(s.url,/^https:/);}
 assert.deepEqual(index.references.map(r=>r.id),['MA26-VAT-RATES','MA26-IMPORT-BASIS','MA26-VAT-PRORATA']);
 for(const r of index.references){assert.equal(r.revision,1);assert.ok(r.exclusions.length);for(const l of r.locators){assert.ok(ids.has(l.source));assert.ok(l.locator);}}
});
test('public benchmark art 121 + art 104: manually selected 20%, 3/5 mixed turnover',()=>{
 assert.deepEqual(run('0.2'),['1102500','220500','1278000','132300','88200']);
});
test('public benchmark art 121 + art 104: manually selected 10%, 3/5 mixed turnover',()=>{
 assert.deepEqual(run('0.1'),['1102500','110250','1167750','66150','44100']);
});
test('public benchmark: declared no right and full right preserve gross cash',()=>{
 assert.deepEqual(run('0.2','NO_RIGHT_DECLARED'),['1102500','220500','1278000','0','220500']);
 assert.deepEqual(run('0.2','FULL_RIGHT_DECLARED'),['1102500','220500','1278000','220500','0']);
});
test('public benchmark: unresolved import inventory prevents downstream calculation',()=>{
 const e=evidence();e.entryTaxesComplete=false;
 assert.throws(()=>reconcileImportBasis(sample(),e),/IMPORT_BASIS_REVIEW_REQUIRED/);
 const s=sample();s.charges.splice(1,1);
 assert.throws(()=>reconcileImportBasis(s,evidence()),/IMPORT_BASIS_TAX_INVENTORY/);
});
test('public benchmark: valid import arithmetic does not prove recovery entitlement',()=>{
 const b=reconcileImportBasis(sample(),evidence());const r=recovery(b.calculation.vatMinor);
 r.paymentReviewed=false;assert.throws(()=>reviewVatRecovery(r),/EVIDENCE_REVIEW/);
 r.paymentReviewed=true;r.turnover.classificationReviewed=false;
 assert.throws(()=>reviewVatRecovery(r),/TURNOVER_REVIEW/);
});
test('public benchmark: no automatic admission from index and no event beyond review boundary',()=>{
 const s=sample();s.vatRate.kind='DOCUMENTARY_CANDIDATE';assert.throws(()=>reconcileImportBasis(s,evidence()),/RULE_NOT_ADMITTED/);
 const e=evidence();e.reviewedOn='2026-12-10';assert.throws(()=>reconcileImportBasis(sample(),e),/IMPORT_BASIS_REFERENCE_SCOPE/);
 const r=recovery('220500');r.reviewedOn='2026-12-10';assert.throws(()=>reviewVatRecovery(r),/DATE/);
});
