// SC-L05D. Exact profitability derived solely from economic terminal buckets.
import {parseContract} from './contract.ts';
import {identifier,record,list,fail,type Unit} from './inputs.ts';
import {rational,fromDecimal,add,sub,mul,div,type Rational} from './exact.ts';
import {evaluate} from './engine.ts';
const zero=rational(0n),one=rational(1n);
const sum=(xs:Rational[])=>xs.reduce(add,zero);
function positive(x:Rational,code:string){if(x.n<=0n)return fail(code);return x;}
function nonnegative(x:Rational,code:string){if(x.n<0n)return fail(code);return x;}
function ratio(x:Rational,code:string){if(x.n<0n||x.n>=x.d)return fail(code);return x;}
export function financialIndicators(input:unknown,spec:unknown){
  const c=parseContract(input),s=record(spec,['version','currency','quantityRef','netRevenueRef','listPriceRef','discountRef','targetMarginRef','fixedBuckets','variableBuckets']);
  if(s.version!==1||typeof s.currency!=='string'||! /^[A-Z]{3}$/.test(s.currency))return fail('INDICATOR_POLICY');
  const currency=s.currency,variables=new Map(c.inputs.variables.map(v=>[v.id,v])),estimates=new Set<string>();
  function variable(ref:unknown){const v=variables.get(identifier(ref));if(!v||v.value.state==='unknown')return fail('INDICATOR_UNKNOWN');if(v.value.state==='estimated')estimates.add(v.id);return {unit:v.unit,value:fromDecimal(v.value.decimal)};}
  const quantity=variable(s.quantityRef),revenue=variable(s.netRevenueRef),price=variable(s.listPriceRef),discount=variable(s.discountRef),target=variable(s.targetMarginRef);
  if(quantity.unit.kind!=='measure'||quantity.unit.dimension==='ratio')return fail('QUANTITY_UNIT');
  const qtyUnit=quantity.unit;
  if(revenue.unit.kind!=='money'||revenue.unit.currency!==currency||price.unit.kind!=='rate'||price.unit.numerator.kind!=='money'||price.unit.numerator.currency!==currency||price.unit.denominator.kind!=='measure'||price.unit.denominator.dimension!==qtyUnit.dimension||price.unit.denominator.symbol!==qtyUnit.symbol)return fail('INDICATOR_UNIT');
  for(const u of [discount.unit,target.unit])if(u.kind!=='measure'||u.dimension!=='ratio'||u.symbol!=='one')return fail('RATIO_UNIT');
  const q=positive(quantity.value,'ZERO_QUANTITY'),r=nonnegative(revenue.value,'NEGATIVE_REVENUE'),lp=nonnegative(price.value,'NEGATIVE_PRICE'),disc=ratio(discount.value,'DISCOUNT'),marginTarget=ratio(target.value,'TARGET_MARGIN');
  const e=evaluate(c);if(!e.ledger||e.ledger.state==='incomplete')return fail('INCOMPLETE_LEDGER');
  e.ledger.estimates.forEach(id=>estimates.add(id));
  const economic=e.ledger.buckets.filter(b=>b.role==='ECONOMIC');
  if(!economic.length||economic.some(b=>b.currency!==currency))return fail('ECONOMIC_CURRENCY');
  const fixed=list(s.fixedBuckets).map(identifier),variableIds=list(s.variableBuckets).map(identifier),all=[...fixed,...variableIds],ids=new Set(all),actual=new Set(economic.map(b=>b.bucketId));
  if(all.length!==ids.size||ids.size!==actual.size||[...ids].some(id=>!actual.has(id)))return fail('COST_PARTITION');
  const amount=(id:string)=>{const b=economic.find(x=>x.bucketId===id)!;return rational(BigInt(b.minor),10n**BigInt(b.scale));};
  const fixedCost=nonnegative(sum(fixed.map(amount)),'NEGATIVE_FIXED_COST'),variableCost=nonnegative(sum(variableIds.map(amount)),'NEGATIVE_VARIABLE_COST'),cost=add(fixedCost,variableCost),unitCost=div(cost,q),variableUnit=div(variableCost,q);
  const profit=sub(r,cost),sellingPrice=div(r,q),discountedPrice=mul(lp,sub(one,disc)),contribution=sub(discountedPrice,variableUnit),targetPrice=div(unitCost,sub(one,marginTarget));
  const breakEven=contribution.n>0n?div(fixedCost,contribution):null;
  const breakEvenWhole=breakEven&&qtyUnit.dimension==='count'?rational((breakEven.n+breakEven.d-1n)/breakEven.d):null;
  return {currency,quantityUnit:qtyUnit,state:estimates.size?'estimated':'confirmed',estimates:[...estimates].sort(),costAuthority:'LEDGER_ECONOMIC' as const,
    totalCost:cost,fixedCost,variableCost,unitCost,variableUnit,profit,actualUnitPrice:sellingPrice,margin:r.n===0n?null:div(profit,r),markup:cost.n===0n?null:div(profit,cost),
    minimumUnitPrice:unitCost,targetUnitPrice:targetPrice,targetRevenue:mul(targetPrice,q),discountedUnitPrice:discountedPrice,contributionPerUnit:contribution,
    maxDiscountForTarget:lp.n>0n&&sub(lp,targetPrice).n>=0n?div(sub(lp,targetPrice),lp):null,breakEvenQuantity:breakEven,breakEvenWholeQuantity:breakEvenWhole,
    assumptions:['FIXED_COST_CONSTANT','VARIABLE_COST_LINEAR','NET_REVENUE_EXPLICIT','NO_TAX_INFERENCE']};
}
