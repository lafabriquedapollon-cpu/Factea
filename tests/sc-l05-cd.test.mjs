import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,plan,spec,referenceChecks,v,mad} from '../labs/smart-calculator-l05/checks.mjs';
import {evaluateProduction} from '../src/domain/smartCalculator/production.ts';
import {financialIndicators} from '../src/domain/smartCalculator/indicators.ts';
test('L05C/D independent hand reference and real snapshot',()=>assert.equal(referenceChecks().total,'160'));
for(const [name,mutate] of [
 ['mass loss mismatch',(f,p)=>f.inputs.variables.find(v=>v.id==='lossB').value.decimal='2'],['quantity continuity',(f,p)=>p.stages[1].inputQuantityRef='qtyIn'],['unknown mass',(f,p)=>f.inputs.variables.find(v=>v.id==='qtyB').value={state:'unknown',reason:'Missing'}],['loss policy',(f,p)=>p.stages[1].costPolicy='ABSORB'],['unassigned output',(f,p)=>p.stages[1].outputs.pop()],['wrong weight',(f,p)=>f.ledger.operations[2].outputs[0].weightRef='qtyC'],['reverse material order',(f,p)=>p.stages.reverse()],['duplicate stage',(f,p)=>p.stages.push({...p.stages[0],id:'other'})]
])test('L05C rejects '+name,()=>{const f=fixture(),p=plan();mutate(f,p);assert.throws(()=>evaluateProduction(f,p),/SC:/);});
test('L05C explicit valuation policy is separate from material quantity',()=>{const f=fixture(),p=plan();p.stages[1].valuation='EXPLICIT';f.ledger.operations[2].outputs[0].weightRef='qtyC';assert.doesNotThrow(()=>evaluateProduction(f,p));});
for(const [name,mutate] of [
 ['overlap',(f,s)=>s.fixedBuckets.push('variable')],['missing cost',(f,s)=>s.variableBuckets=[]],['unknown revenue',(f,s)=>f.inputs.variables.find(v=>v.id==='revenue').value={state:'unknown',reason:'Missing'}],['zero quantity',(f,s)=>f.inputs.variables.find(v=>v.id==='sold').value.decimal='0'],['target 100%',(f,s)=>f.inputs.variables.find(v=>v.id==='target').value.decimal='1'],['discount 100%',(f,s)=>f.inputs.variables.find(v=>v.id==='discount').value.decimal='1'],['wrong currency',(f,s)=>s.currency='USD']
])test('L05D rejects '+name,()=>{const f=fixture(),s=spec();mutate(f,s);assert.throws(()=>financialIndicators(f,s),/SC:/);});
test('L05D denominator abstention, no break-even when contribution nonpositive',()=>{const f=fixture();f.inputs.variables.find(v=>v.id==='revenue').value.decimal='0';f.inputs.variables.find(v=>v.id==='listPrice').value.decimal='10';const i=financialIndicators(f,spec());assert.equal(i.margin,null);assert.equal(i.breakEvenQuantity,null);assert.equal(i.maxDiscountForTarget,null);});
test('L05D cash/recoverable excluded and estimated inputs disclosed',()=>{const f=fixture();f.inputs.variables.push(v('tax',mad,'40'));f.ledger.sources.push({id:'taxS',variableId:'tax',evidenceId:'taxInvoice',role:'RECOVERABLE'});f.ledger.terminals.push({tokenId:'taxS',bucketId:'variable'});f.inputs.variables.find(v=>v.id==='revenue').value.state='estimated';const i=financialIndicators(f,spec());assert.equal(i.totalCost.n,160n);assert.equal(i.state,'estimated');assert.deepEqual(i.estimates,['revenue']);});
