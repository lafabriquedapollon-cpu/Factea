// SC-L06C: dated cash simulation, no inferred payment dates or automatic VAT refunds.
import {record,list,identifier,fail,description} from './inputs.ts';
import {rational} from './exact.ts';
import {currency,day} from './fiscal.ts';
const kinds=['SALE','SUPPLIER','TAX_PAYMENT','VAT_REFUND','DEPOSIT_OUT','DEPOSIT_IN','LOAN_DRAW','PRINCIPAL','INTEREST','BANK_FEE','GUARANTEE_LOCK','GUARANTEE_RELEASE'] as const;
type Kind=typeof kinds[number];
const incoming=new Set<Kind>(['SALE','VAT_REFUND','DEPOSIT_IN','LOAN_DRAW','GUARANTEE_RELEASE']);
function minor(v:unknown){if(typeof v!=='string'||!/^(0|[1-9][0-9]{0,95})$/.test(v))return fail('MINOR');return BigInt(v);}
function signed(v:unknown){if(typeof v!=='string'||!/^(0|-?[1-9][0-9]{0,95})$/.test(v))return fail('MINOR');return BigInt(v);}
const safe=(v:bigint)=>rational(v).n;
export function cashSchedule(input:unknown){
 const version=(input as {version?:unknown}|null)?.version;
 const x=record(input,version===2?['version','currency','scale','start','end','openingMinor','openingObligations','installments','events']:['version','currency','scale','start','end','openingMinor','events']);
 if((x.version!==1&&x.version!==2)||typeof x.scale!=='number'||!Number.isInteger(x.scale)||x.scale<0||x.scale>12)return fail('VERSION');
 const c=currency(x.currency),start=day(x.start),end=day(x.end);if(start>end)return fail('HORIZON');
 const ids=new Set<string>(),obligations=new Map<string,{kind:'LOAN'|'GUARANTEE'|'DEPOSIT';balance:bigint}>();
 const initial=x.version===2?list(x.openingObligations,500).map(v=>{
  const o=record(v,['id','kind','minor','evidence','certainty']),id=identifier(o.id);
  if(obligations.has(id)|| (o.kind!=='LOAN'&&o.kind!=='GUARANTEE'&&o.kind!=='DEPOSIT'))return fail('OPENING_OBLIGATION');
  if(o.certainty!=='CONFIRMED'&&o.certainty!=='ASSUMED')return fail('EVENT_CERTAINTY');
  const balance=minor(o.minor);obligations.set(id,{kind:o.kind,balance});
  return {id,kind:o.kind,minor:balance.toString(),evidence:description(o.evidence),certainty:o.certainty};
 }):[];
 const events=list(x.events,500).map(v=>{
  const o=record(v,['id','date','kind','minor','obligationId','evidence','certainty']),id=identifier(o.id),date=day(o.date);
  if(ids.has(id)||date<start||date>end)return fail('EVENT');ids.add(id);
  if(typeof o.kind!=='string'||!kinds.includes(o.kind as Kind))return fail('EVENT_KIND');
  if(o.certainty!=='CONFIRMED'&&o.certainty!=='ASSUMED')return fail('EVENT_CERTAINTY');
  return {id,date,kind:o.kind as Kind,amount:minor(o.minor),obligationId:identifier(o.obligationId),evidence:description(o.evidence),certainty:o.certainty};
 }).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:Number(incoming.has(a.kind))-Number(incoming.has(b.kind))||(a.id<b.id?-1:a.id>b.id?1:0));
 // Outflows before inflows on the same date: conservative intraday peak; not a bank statement.
 let balance=signed(x.openingMinor),minimum=balance,financingCharges=0n,draws=0n,principal=0n;
 const rows=events.map(e=>{
  const kind=e.kind==='LOAN_DRAW'||e.kind==='PRINCIPAL'?'LOAN':e.kind==='GUARANTEE_LOCK'||e.kind==='GUARANTEE_RELEASE'?'GUARANTEE':e.kind==='DEPOSIT_OUT'||e.kind==='DEPOSIT_IN'?'DEPOSIT':null;
  if(kind){
   const opens=e.kind==='LOAN_DRAW'||e.kind==='GUARANTEE_LOCK'||e.kind==='DEPOSIT_OUT',prior=obligations.get(e.obligationId);
   if(prior&&prior.kind!==kind)return fail('OBLIGATION_KIND');
   const next=safe((prior?.balance??0n)+(opens?e.amount:-e.amount));if(next<0n)return fail('OBLIGATION_OVERPAY');
   obligations.set(e.obligationId,{kind,balance:next});
  }
  if(e.kind==='LOAN_DRAW')draws=safe(draws+e.amount);
  if(e.kind==='PRINCIPAL')principal=safe(principal+e.amount);
  if(e.kind==='INTEREST'||e.kind==='BANK_FEE')financingCharges=safe(financingCharges+e.amount);
  balance=safe(balance+(incoming.has(e.kind)?e.amount:-e.amount));if(balance<minimum)minimum=balance;
  return {...e,amount:e.amount.toString(),balanceMinor:balance.toString()};
 });
 const usedPayments=new Set<string>(),installmentIds=new Set<string>();
 const installments=x.version===2?list(x.installments,500).map(v=>{
  const o=record(v,['id','dueDate','kind','obligationId','minor','paymentEventIds','evidence']),id=identifier(o.id),dueDate=day(o.dueDate),obligationId=identifier(o.obligationId),amount=minor(o.minor);
  if(installmentIds.has(id)||dueDate>end||amount===0n)return fail('INSTALLMENT');installmentIds.add(id);
  if(o.kind!=='SUPPLIER'&&o.kind!=='SALE'&&o.kind!=='PRINCIPAL'&&o.kind!=='INTEREST'&&o.kind!=='TAX_PAYMENT')return fail('INSTALLMENT_KIND');
  const refs=list(o.paymentEventIds,500).map(identifier);let paid=0n,late=0n;
  for(const ref of refs){const e=events.find(e=>e.id===ref);if(!e||usedPayments.has(ref)||e.kind!==o.kind||e.obligationId!==obligationId)return fail('INSTALLMENT_PAYMENT');
   usedPayments.add(ref);paid=safe(paid+e.amount);if(e.date>dueDate)late=safe(late+e.amount);
  }
  if(paid>amount)return fail('INSTALLMENT_OVERPAY');
  return {id,dueDate,kind:o.kind,obligationId,minor:amount.toString(),paidMinor:paid.toString(),latePaidMinor:late.toString(),unpaidMinor:(amount-paid).toString(),status:paid===amount?'SETTLED':dueDate<end?'OVERDUE_AT_HORIZON':'DUE_AT_HORIZON',evidence:description(o.evidence)};
 }):[];
 return {currency:c,scale:x.scale,start,end,...(x.version===2?{openingObligations:initial,installments,unpaidNotInCashForecast:true}:{}),status:[...events,...initial].some(e=>e.certainty==='ASSUMED')?'SIMULATION':'DOCUMENTED_EVENTS',ordering:'OUTFLOWS_FIRST',rows,closingMinor:balance.toString(),peakAdditionalCashMinor:(minimum<0n?-minimum:0n).toString(),loanDrawMinor:draws.toString(),principalMinor:principal.toString(),financingChargesMinor:financingCharges.toString(),outstanding:[...obligations].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([id,o])=>({id,kind:o.kind,minor:o.balance.toString()}))};
}
