// SC-L06 calculation primitives. Explicit scenario assumptions, NOT a tax advisory engine.
import {record,list,identifier,description,fail} from './inputs.ts';
import {rounding} from './contract.ts';
import {rational,fromDecimal,add,sub,mul,div,quantize,type Rational,type Rounding} from './exact.ts';
export function day(v:unknown):string{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))return fail('DATE');
 const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)return fail('DATE');return v;
}
export function currency(v:unknown):string{if(typeof v!=='string'||!/^[A-Z]{3}$/.test(v))return fail('CURRENCY');return v;}
const nonnegative=(v:unknown)=>{const r=fromDecimal(v);if(r.n<0n)return fail('NEGATIVE');return r;};
const fraction=(v:unknown)=>{const r=nonnegative(v);if(r.n>r.d)return fail('FRACTION');return r;};
const positive=(v:unknown)=>{const r=nonnegative(v);if(r.n===0n)return fail('POSITIVE');return r;};
const checked=(n:bigint)=>rational(n).n;
export type Policy={currency:string;scale:number;mode:Rounding};
function policy(v:unknown):Policy{const x=record(v,['currency','scale','mode']);return {currency:currency(x.currency),...rounding(x.scale,x.mode)};}
function money(n:bigint,p:Policy){return rational(n,10n**BigInt(p.scale));}
function minor(v:unknown,p:Policy):bigint{const r=nonnegative(v),m=quantize(r,p.scale,p.mode);const q=money(m,p);if(q.n!==r.n||q.d!==r.d)return fail('MONEY_PRECISION');return m;}
// Only manually acknowledged, dated assumptions are admitted in V1 until a trusted reviewed registry is shipped.
export function assumption(v:unknown,asOf:string){
 const o=record(v,['kind','id','value','validFrom','validThrough','evidence','reviewId']);
 if(o.kind!=='MANUAL')return fail('RULE_NOT_ADMITTED');
 const validFrom=day(o.validFrom),validThrough=day(o.validThrough);
 if(validFrom>validThrough||asOf<validFrom||asOf>validThrough)return fail('RULE_EXPIRED');
 return {kind:'MANUAL' as const,id:identifier(o.id),value:nonnegative(o.value),validFrom,validThrough,evidence:description(o.evidence),reviewId:identifier(o.reviewId)};
}
function vat(base:bigint,rate:Rational,recovery:Rational,p:Policy,kind:'HT'|'TTC'){
 const one=rational(1n),a=money(base,p),net=kind==='HT'?base:quantize(div(a,add(one,rate)),p.scale,p.mode);
 const tax=kind==='HT'?quantize(mul(a,rate),p.scale,p.mode):checked(base-net);
 const gross=checked(net+tax),recoverable=quantize(mul(money(tax,p),recovery),p.scale,p.mode),nonRecoverable=checked(tax-recoverable);
 if(recoverable<0n||recoverable>tax)return fail('VAT_CONSERVATION');
 return {net:net.toString(),vat:tax.toString(),gross:gross.toString(),recoverable:recoverable.toString(),nonRecoverable:nonRecoverable.toString(),economic:checked(net+nonRecoverable).toString()};
}
export function calculateVat(input:unknown){
 const x=record(input,['version','asOf','policy','basis','amount','rate','recovery','evidenceId','paymentDate']);
 if(x.version!==1||(x.basis!=='HT'&&x.basis!=='TTC'))return fail('VAT_BASIS');
 const asOf=day(x.asOf),p=policy(x.policy),rate=assumption(x.rate,asOf),recovery=assumption(x.recovery,asOf);
 if(rate.value.n>rate.value.d||recovery.value.n>recovery.value.d)return fail('FRACTION');
 const amounts=vat(minor(x.amount,p),rate.value,recovery.value,p,x.basis);
 return {status:'SIMULATION_MANUAL' as const,policy:p,asOf,evidenceId:identifier(x.evidenceId),paymentDate:day(x.paymentDate),amounts,assumptions:[rate,recovery],cashOutMinor:amounts.gross,automaticRecoveryCashMinor:'0'};
}
export function calculateImport(input:unknown){
 const x=record(input,['version','asOf','policy','origin','regime','hsCode','valuationEvidence','customsComponents','charges','vatRate','recovery','paymentDate']);
 if(x.version!==1)return fail('VERSION');
 const asOf=day(x.asOf),p=policy(x.policy),origin=description(x.origin),regime=description(x.regime),valuationEvidence=description(x.valuationEvidence);
 if(typeof x.hsCode!=='string'||!/^\d{6,10}$/.test(x.hsCode))return fail('HS_CODE');
 const seen=new Set<string>(),unique=(v:unknown)=>{const id=identifier(v);if(seen.has(id))return fail('DUP_EVIDENCE');seen.add(id);return id;};
 // The caller explicitly reconciles customs valuation components. Customs and payment FX may differ.
 const components=list(x.customsComponents,100).map(v=>{
  const a=record(v,['evidenceId','currency','amount','customsFx','paymentFx']);
  const evidenceId=unique(a.evidenceId),from=currency(a.currency),amount=nonnegative(a.amount);
  const customsFx=assumption(a.customsFx,asOf),paymentFx=assumption(a.paymentFx,asOf);
  if(customsFx.value.n<=0n||paymentFx.value.n<=0n||(from===p.currency&&(customsFx.value.n!==customsFx.value.d||paymentFx.value.n!==paymentFx.value.d)))return fail('FX');
  return {evidenceId,from,customsFx,paymentFx,customs:quantize(mul(amount,customsFx.value),p.scale,p.mode),paid:quantize(mul(amount,paymentFx.value),p.scale,p.mode)};
 });
 if(!components.length)return fail('VALUATION');
 const base=components.reduce((s,c)=>checked(s+c.customs),0n),paid=components.reduce((s,c)=>checked(s+c.paid),0n);
 // Explicit ad-valorem or fixed charges; only designated charges enter import VAT base.
 const charges=list(x.charges,100).map(v=>{
  const a=record(v,['evidenceId','kind','basis','parameter','includedInVatBase']);
  if(a.kind!=='DUTY'&&a.kind!=='OTHER_TAX'&&a.kind!=='BANK'&&a.kind!=='SERVICE')return fail('CHARGE_KIND');
  if(a.basis!=='VALUE'&&a.basis!=='FIXED')return fail('CHARGE_BASIS');
  if(typeof a.includedInVatBase!=='boolean')return fail('VAT_BASE');
  const parameter=assumption(a.parameter,asOf),amount=a.basis==='VALUE'?quantize(mul(money(base,p),parameter.value),p.scale,p.mode):quantize(parameter.value,p.scale,p.mode);
  return {evidenceId:unique(a.evidenceId),kind:a.kind,parameter,includedInVatBase:a.includedInVatBase,minor:amount};
 });
 const vatBase=charges.filter(c=>c.includedInVatBase).reduce((s,c)=>checked(s+c.minor),base),rate=assumption(x.vatRate,asOf),recovery=assumption(x.recovery,asOf);
 if(rate.value.n>rate.value.d||recovery.value.n>recovery.value.d)return fail('FRACTION');
 const taxes=vat(vatBase,rate.value,recovery.value,p,'HT'),chargeTotal=charges.reduce((s,c)=>checked(s+c.minor),0n);
 const cash=checked(paid+chargeTotal+BigInt(taxes.vat)),economic=checked(cash-BigInt(taxes.recoverable));
 return {status:'SIMULATION_MANUAL' as const,asOf,policy:p,origin,regime,hsCode:x.hsCode,valuationEvidence,paymentDate:day(x.paymentDate),customsValueMinor:base.toString(),supplierPaymentMinor:paid.toString(),vatBaseMinor:vatBase.toString(),vatMinor:taxes.vat,recoverableMinor:taxes.recoverable,economicMinor:economic.toString(),cashOutMinor:cash.toString(),automaticRecoveryCashMinor:'0',components,charges,assumptions:[rate,recovery]};
}
