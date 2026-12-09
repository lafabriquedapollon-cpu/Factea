// L12A preparation ONLY. Not a license, payment system, production feature gate or telemetry.
import {demoScenario} from '../../src/domain/smartCalculator/demoExamples.ts';
import {compareScenarios} from '../../src/domain/smartCalculator/scenarios.ts';
import {replayBusiness} from '../../src/domain/smartCalculator/businessModels.ts';
const kinds=Object.freeze(['IMPORT_DISTRIBUTION','TENDER']);
const tiers=Object.freeze({
 DEMO:Object.freeze(['SYNTHETIC_DEMO']),
 SIMULATION:Object.freeze(['SYNTHETIC_DEMO','MANUAL_SIMULATION','DRAFT','VALIDATED_HISTORY','PORTABLE_EXPORT','REVIEWED_IMPORT']),
 INTEGRATION:Object.freeze(['SYNTHETIC_DEMO','MANUAL_SIMULATION','DRAFT','VALIDATED_HISTORY','PORTABLE_EXPORT','REVIEWED_IMPORT','REVIEWED_QUOTE','REVIEWED_CATALOG','REVIEWED_COST','REVIEWED_PROJECT','STOCK_CONTEXT_READ'])
});
const fail=()=>{throw Error('SC_OFFER_PLAN_INPUT');};
const own=(x,k)=>Object.hasOwn(x,k);
function exactRecord(x,keys){if(!x||Object.getPrototypeOf(x)!==Object.prototype||Reflect.ownKeys(x).length!==keys.length||keys.some(k=>!own(x,k)))fail();return x;}
export function offerPlan(input){
 const x=exactRecord(input,['tier','enabledModels']);
 if(typeof x.tier!=='string'||!own(tiers,x.tier)||!Array.isArray(x.enabledModels)||x.enabledModels.length>kinds.length||Array.from(x.enabledModels).some(k=>!kinds.includes(k))||new Set(x.enabledModels).size!==x.enabledModels.length)fail();
 // This projection describes a hypothetical offer, never grants runtime permissions.
 return {version:1,status:'PROPOSAL_ONLY',tier:x.tier,models:kinds.filter(k=>x.enabledModels.includes(k)),capabilities:[...tiers[x.tier]],historicalReadAndBackupRecovery:'NEVER_PAYWALL',actualLicense:'NOT_IMPLEMENTED',billing:'DISABLED',externalTransmission:'DISABLED',activation:'DISABLED',collection:'DISABLED'};
}
export function syntheticOfferDemo(input,kind){
 const p=offerPlan(input);if(!p.models.includes(kind))fail();
 const prices=kind==='IMPORT_DISTRIBUTION'?['250','275','225']:['100','110','90'];
 const scenarios=prices.map(price=>demoScenario(kind,price));
 const comparison=compareScenarios({schema:1,central:scenarios[0],favorable:scenarios[1],adverse:scenarios[2]});
 return {kind,fictional:true,scope:'MANUAL_REFERENCE_ONLY',rows:comparison.rows.map(({wire,...x})=>{replayBusiness(wire);return x;}),actualBusinessWrites:'DISABLED',externalTransmission:'DISABLED',probabilities:'NOT_PROVIDED'};
}
function minor(x){if(typeof x!=='string'||!/^(0|[1-9][0-9]{0,11})$/.test(x))fail();return BigInt(x);}
function count(x){if(!Number.isSafeInteger(x)||x<0||x>1000000)fail();return BigInt(x);}
export function offerEconomics(input){
 const x=exactRecord(input,['accounts','priceMinor','serviceCostMinor','paymentCostMinor','aiCostMinor','fixedCostMinor','aiMode']);
 const accounts=count(x.accounts),price=minor(x.priceMinor),service=minor(x.serviceCostMinor),payment=minor(x.paymentCostMinor),ai=minor(x.aiCostMinor),fixed=minor(x.fixedCostMinor);
 if(!['LOCAL_ONLY','HYPOTHETICAL_PAID'].includes(x.aiMode)||x.aiMode==='LOCAL_ONLY'&&ai!==0n)fail();
 const variable=service+payment+ai,contribution=price-variable,revenue=accounts*price,totalVariable=accounts*variable,net=revenue-totalVariable-fixed;
 const breakEven=fixed===0n&&contribution>=0n?0n:contribution>0n?(fixed+contribution-1n)/contribution:null;
 return {status:'HYPOTHETICAL_NOT_APPROVED',period:'MONTH',currency:'MAD',scale:2,aiMode:x.aiMode,accounts:x.accounts,priceMinor:price.toString(),serviceCostMinor:service.toString(),paymentCostMinor:payment.toString(),aiCostMinor:ai.toString(),fixedCostMinor:fixed.toString(),contributionPerAccountMinor:contribution.toString(),revenueMinor:revenue.toString(),variableCostMinor:totalVariable.toString(),netContributionMinor:net.toString(),breakEvenAccounts:breakEven?.toString()??null,actualDemand:'UNKNOWN',taxScope:'EXCLUDED_MANUAL_COSTS_ONLY',billing:'DISABLED'};
}
// Conversion is a pure function of supplied aggregate counts, not an analytics tracker.
export function hypotheticalFunnel(input){
 const x=exactRecord(input,['visitors','started','completed','interested','paid']);
 const counts=['visitors','started','completed','interested','paid'].map(k=>count(x[k]));
 if(counts.some((n,i)=>i>0&&n>counts[i-1]))fail();
 const ratio=(n,d)=>d===0n?null:{numerator:n.toString(),denominator:d.toString()};
 return {status:'HYPOTHETICAL_NOT_MEASURED',counts:{...x},startRate:ratio(counts[1],counts[0]),completionRate:ratio(counts[2],counts[1]),interestRate:ratio(counts[3],counts[2]),paidConversion:ratio(counts[4],counts[0]),collection:'DISABLED'};
}
