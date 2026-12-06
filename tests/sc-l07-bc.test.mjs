import test from 'node:test';import assert from 'node:assert/strict';
import {evaluateBusiness,sealBusiness,replayBusiness} from '../src/domain/smartCalculator/businessModels.ts';
import {importFixture,tenderFixture,runReferences} from '../labs/smart-calculator-l07/checks.mjs';
test('two complete manual reference workflows, exact expected amounts and replay',()=>{assert.equal(runReferences().importCost,'1440');});
for(const [name,mutate,code] of [
 ['import cost mismatch',f=>f.draft.contract.inputs.variables.find(v=>v.id==='goodsCost').value.decimal='951','SOURCE_RECONCILIATION'],
 ['cash mismatch',f=>f.cash.events.find(e=>e.id==='gPay').minor='95001','CASH_RECONCILIATION'],
 ['wrong cash date',f=>f.cash.events.find(e=>e.id==='gPay').date='2026-12-12','CASH_DATE'],
 ['missing assumption review',f=>f.case.acknowledgedAssumptions.pop(),'ASSUMPTION_REVIEW'],
 ['wrong review',f=>f.case.import.vatRate.reviewId='other','ASSUMPTION_CONFLICT'],
 ['sellable quantity mismatch',f=>f.case.indicators.quantityRef='qtyIn','SELLABLE_QUANTITY'],
 ['unmatched expenditure',f=>f.cash.events.push({...f.cash.events[0],id:'rogue',obligationId:'unknown'}),'UNMATCHED_SPEND'],
 ['unmatched refund',f=>f.cash.events.push({...f.cash.events[0],id:'refund',kind:'VAT_REFUND',obligationId:'goods'}),'UNMATCHED_REFUND']
])test(name,()=>{const f=importFixture();mutate(f);assert.throws(()=>evaluateBusiness(f),new RegExp(code));});
for(const [name,mutate,code] of [
 ['duplicate direct/indirect cost',f=>f.case.indirectBuckets.push('lineA'),'TENDER_COST_PARTITION'],
 ['omitted contingency',f=>f.case.contingencyBuckets=[],'TENDER_COST_PARTITION'],
 ['zero DQE quantity',f=>f.case.lines[0].quantity='0','POSITIVE'],
 ['wrong sale',f=>f.cash.events.find(e=>e.id==='sale').minor='149999','REVENUE_RECONCILIATION'],
 ['missing guarantee declaration',f=>f.case.guaranteeObligationIds=[],'TENDER_GUARANTEE'],
 ['unacknowledged tax scope',f=>f.case.taxScope='TTC','TENDER_TAX_SCOPE']
])test(name,()=>{const f=tenderFixture();mutate(f);assert.throws(()=>evaluateBusiness(f),new RegExp(code));});
test('full snapshot replay rejects changed outputs, retains original after input changes',()=>{const f=importFixture(),s=sealBusiness(f);f.case.import.recovery.value='0';assert.throws(()=>sealBusiness(f),/SOURCE_RECONCILIATION/);assert.throws(()=>replayBusiness(s.replace('"spendMinor":"157000"','"spendMinor":"157001"')),/BUSINESS_REPLAY/);assert.equal(replayBusiness(s).reconciliation.spendMinor,'157000');});
