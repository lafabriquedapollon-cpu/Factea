// L07B/C — bounded, reconciled business simulation. No tax certification or award forecast.
import {record,list,identifier,description,fail,unit,unitKey} from './inputs.ts';
import {parseModel,canonical,readCanonical} from './models.ts';
import {sealReviewedSnapshot,exportValidated} from './snapshot.ts';
import {engineV1,evaluate} from './engine.ts';
import {calculateImport} from './fiscal.ts';
import {cashSchedule} from './cash.ts';
import {evaluateProduction} from './production.ts';
import {financialIndicators} from './indicators.ts';
import {rational,fromDecimal,add,sub,mul,div,quantize,type Rational} from './exact.ts';
import {type Contract} from './contract.ts';
const sum=(ns:bigint[])=>rational(ns.reduce((a,b)=>a+b,0n)).n;
const same=(a:Rational,b:Rational)=>a.n===b.n&&a.d===b.d;
function positive(x:unknown){const v=fromDecimal(x);if(v.n<=0n)return fail('POSITIVE');return v;}
function nonnegative(x:unknown){const v=fromDecimal(x);if(v.n<0n)return fail('NEGATIVE');return v;}
function strictIds(x:unknown){const ids=list(x,500).map(identifier);if(new Set(ids).size!==ids.length)return fail('DUP_REF');return ids;}
function baseContext(draft:unknown,review:unknown,cashInput:unknown){
 const base=sealReviewedSnapshot(draft,review,engineV1),c=base.contract,e=evaluate(c);
 // V1 reference scenarios intentionally use fully specified hypothetical inputs.
 // "confirmed" in this contract is input completeness, not independent documentary verification.
 if(c.inputs.variables.some(v=>v.value.state!=='confirmed')||!e.ledger||e.ledger.state!=='complete')return fail('REFERENCE_INPUT_REQUIRED');
 const cash=cashSchedule(cashInput),p=c.ledger.rounding.find(x=>x.currency===cash.currency);
 if(!p||p.scale!==cash.scale||c.ledger.rounding.length!==1)return fail('BUSINESS_CURRENCY');
 const sources=new Map(c.ledger.sources.map(s=>{
  const v=c.inputs.variables.find(v=>v.id===s.variableId)!;
  if(v.unit.kind!=='money'||v.unit.currency!==p.currency||v.value.state!=='confirmed'||s.role==='CASH_ONLY')return fail('BUSINESS_SOURCE');
  const n=quantize(fromDecimal(v.value.decimal),p.scale,p.mode);if(n<0n)return fail('NEGATIVE_COST');
  return [s.evidenceId,{source:s,minor:n}] as const;
 }));
 const money=(n:bigint)=>rational(n,10n**BigInt(p.scale));
 return {base,c,e,ledger:e.ledger,cash,p,sources,money,wire:exportValidated(base,engineV1)};
}
type Context=ReturnType<typeof baseContext>;
function sourceMatch(ctx:Context,id:string,minor:bigint,role:'ECONOMIC'|'RECOVERABLE'){
 const s=ctx.sources.get(id);if(!s||s.source.role!==role||s.minor!==minor)return fail('SOURCE_RECONCILIATION');
}
function cashMatch(ctx:Context,revenue:bigint,dated:Map<string,string>){
 const spend=new Map<string,bigint>(),refunds=new Map<string,bigint>();let sales=0n;
 for(const r of ctx.cash.rows){
  const amount=BigInt(r.amount);
  if(r.kind==='SALE')sales=sum([sales,amount]);
  else if(r.kind==='SUPPLIER'||r.kind==='TAX_PAYMENT'||r.kind==='BANK_FEE'||r.kind==='INTEREST'){
   if(!ctx.sources.has(r.obligationId))return fail('UNMATCHED_SPEND');
   if(dated.has(r.obligationId)&&dated.get(r.obligationId)!==r.date)return fail('CASH_DATE');
   spend.set(r.obligationId,sum([spend.get(r.obligationId)??0n,amount]));
  }else if(r.kind==='VAT_REFUND'){
   const s=ctx.sources.get(r.obligationId);if(!s||s.source.role!=='RECOVERABLE')return fail('UNMATCHED_REFUND');
   if(dated.has(r.obligationId)&&r.date<dated.get(r.obligationId)!)return fail('REFUND_DATE');
   refunds.set(r.obligationId,sum([refunds.get(r.obligationId)??0n,amount]));
  }
 }
 if(sales!==revenue)return fail('REVENUE_RECONCILIATION');
 for(const [id,s] of ctx.sources)if((spend.get(id)??0n)!==s.minor||(refunds.get(id)??0n)>s.minor)return fail('CASH_RECONCILIATION');
 return {salesMinor:sales.toString(),spendMinor:sum([...spend.values()]).toString(),refundMinor:sum([...refunds.values()]).toString(),coverage:'FULL_PLANNED_SETTLEMENT_IN_HORIZON' as const};
}
function checkProfiles(model:ReturnType<typeof parseModel>,expected:string[]){
 if(model.profiles.length!==expected.length||expected.some(p=>!model.profiles.some(x=>x===p)))return fail('REFERENCE_PROFILES');
}
function reviewedAssumptions(r:ReturnType<typeof calculateImport>,ids:unknown,reviewId:string){
 const all=[...r.assumptions,...r.components.flatMap(x=>[x.customsFx,x.paymentFx]),...r.charges.map(x=>x.parameter)];
 const map=new Map<string,string>();
 for(const a of all){const fingerprint=canonical(a,true);if(a.reviewId!==reviewId||(map.has(a.id)&&map.get(a.id)!==fingerprint))return fail('ASSUMPTION_CONFLICT');map.set(a.id,fingerprint);}
 const ack=strictIds(ids);if(ack.length!==map.size||ack.some(id=>!map.has(id)))return fail('ASSUMPTION_REVIEW');
 return ack.sort();
}
function confirmedVariable(c:Contract,id:unknown){
 const v=c.inputs.variables.find(v=>v.id===identifier(id));if(!v||v.value.state!=='confirmed')return fail('REFERENCE_INPUT_REQUIRED');return {unit:v.unit,value:fromDecimal(v.value.decimal)};
}
export function evaluateBusiness(input:unknown){
 const x=record(input,['schema','model','draft','review','cash','case']);
 if(x.schema!==1)return fail('BUSINESS_VERSION');
 const model=parseModel(x.model),ctx=baseContext(x.draft,x.review,x.cash);
 if(!x.case||typeof x.case!=='object')return fail('BUSINESS_CASE');
 const kind=(x.case as {kind?:unknown}).kind;
 if(kind==='IMPORT_DISTRIBUTION'){
  checkProfiles(model,['CORE','IMPORT','TRANSFORM','DISTRIBUTE','CASH']);
  const b=record(x.case,['kind','import','production','indicators','taxEconomicEvidenceId','taxRecoverableEvidenceId','acknowledgedAssumptions','revenueTaxScope']);
  if(b.revenueTaxScope!=='NET_REVENUE_ONLY')return fail('REVENUE_TAX_SCOPE');
  const r=calculateImport(b.import);
  if(canonical(r.policy)!==canonical(ctx.p))return fail('BUSINESS_CURRENCY');
  const ack=reviewedAssumptions(r,b.acknowledgedAssumptions,ctx.base.review.reviewId);
  const dated=new Map<string,string>(),linked=new Set<string>();
  function bind(id:string,n:bigint,role:'ECONOMIC'|'RECOVERABLE'){
   if(linked.has(id))return fail('DUP_EVIDENCE');linked.add(id);sourceMatch(ctx,id,n,role);dated.set(id,r.paymentDate);
  }
  r.components.forEach(c=>bind(c.evidenceId,c.paid,'ECONOMIC'));
  r.charges.forEach(c=>bind(c.evidenceId,c.minor,'ECONOMIC'));
  bind(identifier(b.taxEconomicEvidenceId),BigInt(r.vatMinor)-BigInt(r.recoverableMinor),'ECONOMIC');
  bind(identifier(b.taxRecoverableEvidenceId),BigInt(r.recoverableMinor),'RECOVERABLE');
  for(const [id,s] of ctx.sources)if(s.source.role==='RECOVERABLE'&&!linked.has(id))return fail('UNMATCHED_RECOVERABLE');
  const production=evaluateProduction(ctx.c,b.production),indicators=financialIndicators(ctx.c,b.indicators);
  const spec=b.indicators as {quantityRef:unknown;netRevenueRef:unknown};
  const qty=confirmedVariable(ctx.c,spec.quantityRef),revenue=confirmedVariable(ctx.c,spec.netRevenueRef);
  const terminal=new Set(ctx.c.ledger.terminals.map(t=>t.tokenId));
  const finished=production.stages.flatMap(s=>s.outputs.filter(o=>o.kind==='PRODUCT'&&terminal.has(o.tokenId)).map(o=>({unit:s.unit,q:o.quantity})));
  if(!finished.length||finished.some(o=>unitKey(o.unit)!==unitKey(qty.unit))||!same(finished.reduce((s,o)=>add(s,o.q),rational(0n)),qty.value))return fail('SELLABLE_QUANTITY');
  const revenueMinor=quantize(revenue.value,ctx.p.scale,ctx.p.mode);
  if(!same(revenue.value,ctx.money(revenueMinor)))return fail('REVENUE_PRECISION');
  const reconciliation=cashMatch(ctx,revenueMinor,dated);
  return {version:'scBusinessV1',model,status:'RECONCILED_MANUAL_SIMULATION' as const,scope:'NET_REVENUE_ONLY_NO_OUTPUT_VAT',base:ctx.wire,import:r,production,indicators,cash:ctx.cash,reconciliation,acknowledgedAssumptions:ack};
 }
 if(kind==='TENDER'){
  checkProfiles(model,['CORE','TENDER','CASH']);
  const b=record(x.case,['kind','lines','indirectBuckets','contingencyBuckets','taxScope','guaranteeObligationIds']);
  if(b.taxScope!=='HT_ONLY')return fail('TENDER_TAX_SCOPE');
  if([...ctx.sources.values()].some(s=>s.source.role!=='ECONOMIC'))return fail('TENDER_COST_ROLE');
  const buckets=new Map(ctx.ledger.buckets.map(b=>[b.bucketId,b]));
  const used=new Set<string>(),ids=new Set<string>();
  function consume(id:unknown){const k=identifier(id),v=buckets.get(k);if(!v||v.role!=='ECONOMIC'||used.has(k))return fail('TENDER_COST_PARTITION');used.add(k);return BigInt(v.minor);}
  const lines=list(b.lines,500).map(v=>{
   const a=record(v,['id','description','unit','quantity','unitPriceHT','directBucket']),id=identifier(a.id),u=unit(a.unit);
   if(ids.has(id)||u.kind!=='measure'||u.dimension==='ratio')return fail('TENDER_LINE');ids.add(id);
   const quantity=positive(a.quantity),price=nonnegative(a.unitPriceHT),revenue=quantize(mul(quantity,price),ctx.p.scale,ctx.p.mode),direct=consume(a.directBucket);
   return {id,description:description(a.description),unit:u,quantity,unitPriceHT:price,revenueMinor:revenue.toString(),directMinor:direct.toString(),lineContributionMinor:(revenue-direct).toString()};
  });
  if(!lines.length)return fail('NO_TENDER_LINE');
  const indirect=sum(strictIds(b.indirectBuckets).map(consume)),contingency=sum(strictIds(b.contingencyBuckets).map(consume));
  if(used.size!==buckets.size)return fail('TENDER_COST_PARTITION');
  const revenue=sum(lines.map(l=>BigInt(l.revenueMinor))),direct=sum(lines.map(l=>BigInt(l.directMinor))),cost=sum([direct,indirect,contingency]),profit=sum([revenue,-cost]);
  const guarantees=strictIds(b.guaranteeObligationIds),actual=new Set(ctx.cash.rows.filter(r=>r.kind==='GUARANTEE_LOCK'||r.kind==='GUARANTEE_RELEASE').map(r=>r.obligationId));
  if(guarantees.length!==actual.size||guarantees.some(id=>!actual.has(id)))return fail('TENDER_GUARANTEE');
  const reconciliation=cashMatch(ctx,revenue,new Map());
  return {version:'scBusinessV1',model,status:'RECONCILED_MANUAL_SIMULATION' as const,scope:'HT_ONLY_NO_TAX_CASH',base:ctx.wire,lines,revenueMinor:revenue.toString(),directMinor:direct.toString(),indirectMinor:indirect.toString(),contingencyMinor:contingency.toString(),totalCostMinor:cost.toString(),profitMinor:profit.toString(),margin:revenue===0n?null:rational(profit,revenue),guaranteeObligationIds:guarantees,cash:ctx.cash,reconciliation,awardPrediction:'NOT_PROVIDED' as const};
 }
 return fail('BUSINESS_CASE');
}
// Evaluate the canonical detached input once, then seal that exact result.
export function evaluateAndSealBusiness(input:unknown){
 const detached=readCanonical(canonical(input));
 const output=evaluateBusiness(detached);
 const wire=canonical({schema:1,kind:'businessReplay',input:detached,output},true);
 return {output,wire};
}
export function sealBusiness(input:unknown):string{
 return evaluateAndSealBusiness(input).wire;
}
export function replayBusiness(wire:unknown){
 const x=record(readCanonical(wire),['schema','kind','input','output']);
 if(x.schema!==1||x.kind!=='businessReplay'||sealBusiness(x.input)!==wire)return fail('BUSINESS_REPLAY');
 return x.output;
}
