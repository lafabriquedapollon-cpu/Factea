// L08C/D. Pure comparison and evidence explanations of the bounded L07 reference models.
import {record,identifier,fail} from './inputs.ts';
import {canonical,readCanonical} from './models.ts';
import {evaluateBusiness,evaluateAndSealBusiness} from './businessModels.ts';
import {replayValidated} from './snapshot.ts';
import {engineV1,evaluate} from './engine.ts';
import {rational,fromDecimal,add,sub,mul,div,quantize,type Rational} from './exact.ts';
type Business=ReturnType<typeof evaluateBusiness>;
function exactMinor(a:Rational,scale:number){
 const n=mul(a,rational(10n**BigInt(scale)));if(n.d!==1n)return fail('COMPARISON_MINOR');return n.n;
}
function summarize(b:Business){
 const currency=b.cash.currency,scale=b.cash.scale;
 let profit:bigint,cost:bigint,revenue:bigint;
 if('indicators'in b&&b.indicators){
  profit=exactMinor(b.indicators.profit,scale);cost=exactMinor(b.indicators.totalCost,scale);revenue=profit+cost;
 }else{
  if(b.profitMinor===undefined||b.totalCostMinor===undefined||b.revenueMinor===undefined)return fail('BUSINESS_CASE');
  profit=BigInt(b.profitMinor);cost=BigInt(b.totalCostMinor);revenue=BigInt(b.revenueMinor);
 }
 return {currency,scale,profitMinor:profit.toString(),costMinor:cost.toString(),revenueMinor:revenue.toString(),closingMinor:b.cash.closingMinor,peakAdditionalCashMinor:b.cash.peakAdditionalCashMinor};
}
export function compareScenarios(input:unknown){
 const x=record(input,['schema','central','favorable','adverse']);if(x.schema!==1)return fail('VERSION');
 const rows=[['CENTRAL',x.central],['FAVORABLE',x.favorable],['ADVERSE',x.adverse]] as const;
 const evaluated=rows.map(([label,scenario])=>{const {output:b,wire}=evaluateAndSealBusiness(scenario);return {label,b,wire};});
 const first=evaluated[0].b,central=summarize(first),model=canonical(first.model);
 const summaries=evaluated.map(({label,b,wire})=>{
  const s=summarize(b);
  if(canonical(b.model)!==model||b.scope!==first.scope||s.currency!==central.currency||s.scale!==central.scale||b.cash.start!==first.cash.start||b.cash.end!==first.cash.end)return fail('SCENARIO_COMPARABILITY');
  const profitDelta=BigInt(s.profitMinor)-BigInt(central.profitMinor),peakDelta=BigInt(s.peakAdditionalCashMinor)-BigInt(central.peakAdditionalCashMinor);
  return {label,...s,profitDeltaMinor:profitDelta.toString(),peakDeltaMinor:peakDelta.toString(),wire,
   directionWarning:label==='FAVORABLE'?(profitDelta<0n||peakDelta>0n):label==='ADVERSE'?(profitDelta>0n||peakDelta<0n):false};
 });
 return {version:'scComparisonV1',status:'MANUAL_SCENARIOS_ONLY',probabilities:'NOT_PROVIDED',model:first.model,rows:summaries};
}
export function sealComparison(input:unknown):string{
 const detached=readCanonical(canonical(input));return canonical({schema:1,kind:'comparisonReplay',input:detached,output:compareScenarios(detached)},true);
}
export function replayComparison(wire:unknown){
 const x=record(readCanonical(wire),['schema','kind','input','output']);
 if(x.schema!==1||x.kind!=='comparisonReplay'||sealComparison(x.input)!==wire)return fail('COMPARISON_REPLAY');
 return x.output;
}
// Single-price what-if: explicit new price, unchanged quantities and costs, no cash forecast.
// Exact theoretical threshold is before price-grid/line rounding; it is not an executable quote.
export function priceSensitivity(scenario:unknown,spec:unknown){
 const b=evaluateBusiness(scenario),s=record(spec,['version','lineId','newUnitPriceHT']);if(s.version!==1)return fail('VERSION');
 const price=fromDecimal(s.newUnitPriceHT);if(price.n<0n)return fail('NEGATIVE_PRICE');
 const base=replayValidated(b.base,engineV1),p=base.contract.ledger.rounding.find(p=>p.currency===b.cash.currency);
 if(!p)return fail('BUSINESS_CURRENCY');
 const minorMoney=(n:bigint)=>rational(n,10n**BigInt(p.scale));
 let quantity:Rational,otherRevenue:Rational,cost:Rational;
 if('indicators'in b&&b.indicators){
  if(s.lineId!==null)return fail('SENSITIVITY_LINE');
  const source=record(scenario,['schema','model','draft','review','cash','case']),c=record(source.case,['kind','import','production','indicators','taxEconomicEvidenceId','taxRecoverableEvidenceId','acknowledgedAssumptions','revenueTaxScope']);
  const q=record(c.indicators,['version','currency','quantityRef','netRevenueRef','listPriceRef','discountRef','targetMarginRef','fixedBuckets','variableBuckets']);
  const v=base.contract.inputs.variables.find(v=>v.id===identifier(q.quantityRef));if(!v||v.value.state!=='confirmed')return fail('QUANTITY_REQUIRED');
  quantity=fromDecimal(v.value.decimal);otherRevenue=rational(0n);cost=b.indicators.totalCost;
 }else{
  if(!b.lines||b.totalCostMinor===undefined)return fail('BUSINESS_CASE');
  const id=identifier(s.lineId),line=b.lines.find(l=>l.id===id);if(!line)return fail('SENSITIVITY_LINE');
  quantity=line.quantity;otherRevenue=minorMoney(b.lines.filter(l=>l.id!==id).reduce((n,l)=>n+BigInt(l.revenueMinor),0n));cost=minorMoney(BigInt(b.totalCostMinor));
 }
 const gap=sub(cost,otherRevenue),threshold=gap.n>0n?div(gap,quantity):rational(0n);
 const changedRevenue=minorMoney(quantize(mul(quantity,price),p.scale,p.mode)),revenue=add(otherRevenue,changedRevenue),profit=sub(revenue,cost);
 return {version:'scPriceSensitivityV1',status:'HYPOTHETICAL_PRICE_ONLY',currency:p.currency,quantity,newUnitPriceHT:price,otherRevenue,cost,revenue,profit,margin:revenue.n===0n?null:div(profit,revenue),theoreticalBreakEvenUnitPrice:threshold,thresholdScope:'BEFORE_PRICE_GRID_AND_LINE_ROUNDING',cash:'NOT_RECALCULATED',probability:'NOT_PROVIDED'};
}
export function explainBusiness(scenario:unknown){
 const b=evaluateBusiness(scenario),base=replayValidated(b.base,engineV1),c=base.contract,e=evaluate(c);
 if(!e.ledger||e.ledger.state!=='complete')return fail('INCOMPLETE_LEDGER');
 const sources=c.ledger.sources.map(s=>{
  const v=c.inputs.variables.find(v=>v.id===s.variableId);if(!v||v.value.state!=='confirmed')return fail('REFERENCE_INPUT_REQUIRED');
  const allocations=e.ledger!.postings.flatMap(p=>p.origins.filter(o=>o.sourceId===s.id).map(o=>{
   const t=c.ledger.terminals.find(t=>t.tokenId===p.tokenId);if(!t)return fail('POSTING_REF');return {tokenId:p.tokenId,bucketId:t.bucketId,minor:o.minor};}));
  const total=allocations.reduce((n,a)=>n+BigInt(a.minor),0n);
  const payments=b.cash.rows.filter(r=>r.obligationId===s.evidenceId&&['SUPPLIER','TAX_PAYMENT','BANK_FEE','INTEREST'].includes(r.kind)).map(r=>({id:r.id,date:r.date,minor:r.amount,certainty:r.certainty}));
  return {sourceId:s.id,evidenceId:s.evidenceId,variableId:v.id,unit:v.unit,inputDecimal:v.value.decimal,provenance:v.value.provenance,role:s.role,allocatedMinor:total.toString(),allocations,payments};
 });
 const totals=summarize(b);
 return {version:'scExplainV1',status:'DETERMINISTIC_EXPLANATION',scope:b.scope,totals,
 formulas:{profit:'revenue HT/net - economic ledger costs',margin:'profit / revenue; undefined at zero revenue',cash:'opening balance + explicit inflows - explicit outflows',peak:'max(0, negative minimum running balance)',recovery:'recoverable VAT excluded from economic cost, cash refund explicit only'},sources,
 risks:['MANUAL_FISCAL_ASSUMPTIONS','NO_OUTPUT_VAT_IN_REFERENCE','FULL_PLANNED_SETTLEMENT_HORIZON','NO_REGULATORY_OR_AWARD_CERTIFICATION'],
 execution:'DISABLED',externalTransmission:'DISABLED'};
}
