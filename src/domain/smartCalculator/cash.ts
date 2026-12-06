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
 const x=record(input,['version','currency','scale','start','end','openingMinor','events']);
 if(x.version!==1||typeof x.scale!=='number'||!Number.isInteger(x.scale)||x.scale<0||x.scale>12)return fail('VERSION');
 const c=currency(x.currency),start=day(x.start),end=day(x.end);if(start>end)return fail('HORIZON');
 const ids=new Set<string>(),obligations=new Map<string,{kind:'LOAN'|'GUARANTEE'|'DEPOSIT';balance:bigint}>();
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
 return {currency:c,scale:x.scale,start,end,status:events.some(e=>e.certainty==='ASSUMED')?'SIMULATION':'DOCUMENTED_EVENTS',ordering:'OUTFLOWS_FIRST',rows,closingMinor:balance.toString(),peakAdditionalCashMinor:(minimum<0n?-minimum:0n).toString(),loanDrawMinor:draws.toString(),principalMinor:principal.toString(),financingChargesMinor:financingCharges.toString(),outstanding:[...obligations].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([id,o])=>({id,kind:o.kind,minor:o.balance.toString()}))};
}
