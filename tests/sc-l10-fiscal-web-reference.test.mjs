// Documentary arithmetic checks for the CGI 2026 arts 99/121.
 // Inputs are hypothetical; these tests cannot admit a tariff or entitlement.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateImport,calculateVat} from '../src/domain/smartCalculator/fiscal.ts';
const asOf='2026-12-09',policy={currency:'MAD',scale:2,mode:'HALF_AWAY'};
const a=(id,value)=>({kind:'MANUAL',id,value,validFrom:'2026-01-01',validThrough:'2026-12-31',evidence:'Hypothetical scenario; CGI 2026 arithmetic reference only',reviewId:'webReference'});
const charge=(evidenceId,kind,basis,value,includedInVatBase)=>({evidenceId,kind,basis,parameter:a(evidenceId+'Rate',value),includedInVatBase});
const sample=()=>({version:1,asOf,policy,origin:'FICTITIOUS',regime:'FICTITIOUS',hsCode:'123456',valuationEvidence:'Synthetic value only',customsComponents:[{evidenceId:'lot',currency:'USD',amount:'1000',customsFx:a('cf','10'),paymentFx:a('pf','9.5')}],charges:[charge('duty','DUTY','VALUE','0.1',true),charge('entryTax','OTHER_TAX','FIXED','25',true),charge('bank','BANK','FIXED','50',false)],vatRate:a('vat','0.2'),recovery:a('recovery','0.5'),paymentDate:asOf});
test('CGI art 121 arithmetic scenario: other entry tax included, bank excluded, two FX rates',()=>{
 const x=calculateImport(sample());
 assert.equal(x.status,'SIMULATION_MANUAL');
 assert.deepEqual([x.customsValueMinor,x.supplierPaymentMinor,x.vatBaseMinor,x.vatMinor,x.cashOutMinor,x.recoverableMinor,x.economicMinor,x.automaticRecoveryCashMinor],['1000000','950000','1102500','220500','1278000','110250','1167750','0']);
 assert.deepEqual(x.charges.map(c=>c.minor.toString()),['100000','2500','5000']);
});
test('10% is a hypothetical selected reduced rate, not an inferred classification',()=>{
 const s=sample();s.vatRate=a('vat','0.1');const x=calculateImport(s);
 assert.deepEqual([x.vatBaseMinor,x.vatMinor,x.cashOutMinor,x.recoverableMinor,x.economicMinor],['1102500','110250','1167750','55125','1112625']);
});
test('recovery 0/50/100 percent never changes gross import cash or implies refund',()=>{
 for(const [r,rec,cost] of [['0','0','1278000'],['0.5','110250','1167750'],['1','220500','1057500']]){
  const s=sample();s.recovery=a('recovery',r);const x=calculateImport(s);
  assert.deepEqual([x.cashOutMinor,x.recoverableMinor,x.economicMinor,x.automaticRecoveryCashMinor],['1278000',rec,cost,'0']);
 }
});
test('domestic HT/TTC with explicitly selected rates and partial recovery',()=>{
 for(const [rate,ht,ttc,tax,rec,economic] of [['0.2','1000','1200','20000','10000','110000'],['0.1','1000','1100','10000','5000','105000']]){
  const calc=(basis,amount)=>calculateVat({version:1,asOf,policy,basis,amount,rate:a('vat',rate),recovery:a('rec','0.5'),evidenceId:'invoice',paymentDate:asOf});
  const h=calc('HT',ht),t=calc('TTC',ttc);
  assert.deepEqual(h.amounts,t.amounts);
  assert.deepEqual([h.amounts.net,h.amounts.vat,h.amounts.recoverable,h.amounts.economic,h.cashOutMinor,h.automaticRecoveryCashMinor],['100000',tax,rec,economic,String(Number(ttc)*100),'0']);
 }
});
test('unadmitted rule, expired rate, duplicate source and recovery above 100% refuse',()=>{
 for(const [mutate,code] of [
  [s=>s.vatRate.kind='DOCUMENTARY_CANDIDATE',/RULE_NOT_ADMITTED/],
  [s=>s.vatRate.validThrough='2026-12-08',/RULE_EXPIRED/],
  [s=>s.charges[1].evidenceId='lot',/DUP_EVIDENCE/],
  [s=>s.recovery.value='1.01',/FRACTION/],
  [s=>s.customsComponents[0].customsFx.value='0',/FX/],
 ]){const s=sample();mutate(s);assert.throws(()=>calculateImport(s),code);}
});
test('manual mode does not guarantee statutory completeness: missing entry tax is a different scenario',()=>{
 const s=sample();s.charges[1].includedInVatBase=false;const x=calculateImport(s);
 assert.equal(x.status,'SIMULATION_MANUAL');assert.equal(x.vatBaseMinor,'1100000');assert.equal(x.vatMinor,'220000');
 // An authoritative rules layer MUST NOT treat this manual result as an admitted legal assessment.
});
