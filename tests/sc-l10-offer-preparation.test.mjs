import {test} from 'node:test';
import assert from 'node:assert/strict';
import {offerPlan,syntheticOfferDemo,offerEconomics,hypotheticalFunnel} from '../labs/smart-calculator-l10/offer-plan.mjs';
const plan=(tier,enabledModels=['IMPORT_DISTRIBUTION','TENDER'])=>({tier,enabledModels});
const economic={accounts:100,priceMinor:'10000',serviceCostMinor:'2000',paymentCostMinor:'500',aiCostMinor:'0',fixedCostMinor:'300000',aiMode:'LOCAL_ONLY'};
test('SC L12A plans are explicit, nested and non-executable, recovery is not paywalled',()=>{
 const d=offerPlan(plan('DEMO')),s=offerPlan(plan('SIMULATION')),i=offerPlan(plan('INTEGRATION'));
 assert.deepEqual(d.capabilities,['SYNTHETIC_DEMO']);assert.ok(d.capabilities.every(c=>s.capabilities.includes(c)));assert.ok(s.capabilities.every(c=>i.capabilities.includes(c)));
 assert.ok(!s.capabilities.includes('REVIEWED_QUOTE'));assert.ok(i.capabilities.includes('STOCK_CONTEXT_READ'));
 for(const p of [d,s,i]){assert.equal(p.actualLicense,'NOT_IMPLEMENTED');assert.equal(p.activation,'DISABLED');assert.equal(p.billing,'DISABLED');assert.equal(p.collection,'DISABLED');assert.equal(p.historicalReadAndBackupRecovery,'NEVER_PAYWALL');}
});
test('SC L12A disabled, duplicate and unknown models or tiers fail closed',()=>{
 assert.deepEqual(offerPlan(plan('SIMULATION',[])).models,[]);
 assert.throws(()=>syntheticOfferDemo(plan('DEMO',[]),'TENDER'));
 for(const x of [plan('UNKNOWN'),plan('__proto__'),plan('DEMO',['COMMERCE']),plan('DEMO',['TENDER','TENDER']),plan('DEMO',Array(1)),{...plan('DEMO'),paid:true},null])assert.throws(()=>offerPlan(x));
});
test('SC L12A import synthetic demo exact three scenarios with verified replay',()=>{
 const d=syntheticOfferDemo(plan('DEMO'),'IMPORT_DISTRIBUTION');
 assert.deepEqual(d.rows.map(x=>x.profitMinor),['56000','76000','36000']);
 assert.deepEqual(d.rows.map(x=>x.costMinor),['144000','144000','144000']);
 assert.equal(d.fictional,true);assert.equal(d.actualBusinessWrites,'DISABLED');assert.equal(d.probabilities,'NOT_PROVIDED');
});
test('SC L12A tender synthetic demo exact three scenarios with verified replay',()=>{
 const d=syntheticOfferDemo(plan('DEMO'),'TENDER');
 assert.deepEqual(d.rows.map(x=>x.profitMinor),['45000','55000','35000']);
 assert.deepEqual(d.rows.map(x=>x.costMinor),['105000','105000','105000']);
 assert.equal(d.externalTransmission,'DISABLED');
});
test('SC L12A hypothetical monthly unit economics exact and break-even rounded up',()=>{
 const r=offerEconomics(economic);
 assert.equal(r.revenueMinor,'1000000');assert.equal(r.variableCostMinor,'250000');assert.equal(r.netContributionMinor,'450000');assert.equal(r.breakEvenAccounts,'40');
 assert.equal(offerEconomics({...economic,fixedCostMinor:'300001'}).breakEvenAccounts,'41');
 assert.equal(r.actualDemand,'UNKNOWN');assert.equal(r.billing,'DISABLED');
});
test('SC L12A transparent hypothetical AI cost and local-only constraint',()=>{
 assert.throws(()=>offerEconomics({...economic,aiCostMinor:'1500'}));
 const r=offerEconomics({...economic,aiCostMinor:'1500',aiMode:'HYPOTHETICAL_PAID'});
 assert.equal(r.aiCostMinor,'1500');assert.equal(r.contributionPerAccountMinor,'6000');assert.equal(r.breakEvenAccounts,'50');
});
test('SC L12A zero demand and nonpositive contribution handled without invented break-even',()=>{
 assert.equal(offerEconomics({...economic,accounts:0}).netContributionMinor,'-300000');
 assert.equal(offerEconomics({...economic,priceMinor:'2500'}).breakEvenAccounts,null);
 assert.equal(offerEconomics({...economic,priceMinor:'1000'}).breakEvenAccounts,null);
 assert.equal(offerEconomics({...economic,fixedCostMinor:'0'}).breakEvenAccounts,'0');
});
test('SC L12A refuse invalid numeric inputs, currency ambiguity and extra fields',()=>{
 for(const x of [{...economic,priceMinor:'1,000'},{...economic,priceMinor:10000},{...economic,accounts:-1},{...economic,accounts:1.5},{...economic,aiMode:'UNKNOWN'},{...economic,currency:'USD'},{...economic,serviceCostMinor:'-1'}])assert.throws(()=>offerEconomics(x));
});
test('SC L12A hypothetical funnel uses explicit denominators and never tracks users',()=>{
 const r=hypotheticalFunnel({visitors:100,started:60,completed:30,interested:10,paid:3});
 assert.deepEqual(r.paidConversion,{numerator:'3',denominator:'100'});assert.equal(r.collection,'DISABLED');
 assert.equal(hypotheticalFunnel({visitors:0,started:0,completed:0,interested:0,paid:0}).paidConversion,null);
 assert.throws(()=>hypotheticalFunnel({visitors:10,started:11,completed:3,interested:2,paid:1}));
});
