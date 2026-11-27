import type {CommercialDocument,PaymentMethod} from './types.ts';
import {validDate} from './documents.ts';
import {invoiceBalance} from './dashboard.ts';

export const dueBuckets=['OVERDUE','TODAY','NEXT_7','NEXT_30','LATER','UNDATED','INVALID_DUE'] as const;
export type DueBucket=typeof dueBuckets[number];
export type ReceivableRow={document:CommercialDocument;remainingCents:number;receivedCents:number;daysUntilDue:number|null;bucket:DueBucket};
export type ReceiptRow={documentId:string;paymentId:string;date:string;method:PaymentMethod;amountCents:number};
export type TreasuryIssue={code:'INVALID_INVOICE'|'DUPLICATE_ID'|'DUPLICATE_NUMBER'|'DUPLICATE_PAYMENT'|'UNSAFE_TOTAL'|'INVALID_DUE'|'FUTURE_INVOICE'|'FUTURE_PAYMENT'|'CANCELLED_WITH_PAYMENTS';documentId:string};
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const day=(s:string)=>Date.parse(s+'T00:00:00Z')/86400000;
const isActive=(d:CommercialDocument)=>d.type==='FACTURE'&&(d.status==='FINALIZED'||d.status==='PAID');
export function classifyDue(d:Pick<CommercialDocument,'date'|'dueDate'>,today:string):{bucket:DueBucket;daysUntilDue:number|null}{
 if(!validDate(today))throw Error('Date de référence invalide');
 if(!d.dueDate)return{bucket:'UNDATED',daysUntilDue:null};
 if(!validDate(d.date)||!validDate(d.dueDate)||d.dueDate<d.date)return{bucket:'INVALID_DUE',daysUntilDue:null};
 const n=day(d.dueDate)-day(today);
 return{bucket:n<0?'OVERDUE':n===0?'TODAY':n<=7?'NEXT_7':n<=30?'NEXT_30':'LATER',daysUntilDue:n};
}
/** Snapshot of CURRENT non-cancelled invoices, not a historical accounting reconstruction.
 * Inflows are recorded payments dated through today, not bank receipts or net cash.
 * Date filter applies ONLY to receipts, not current outstanding balances. */
export function treasurySummary(docs:readonly CommercialDocument[],today:string,period:{from?:string;to?:string}={}){
 const from=period.from??'0001-01-01',to=period.to??today;
 if(!validDate(today)||!validDate(from)||!validDate(to)||from>to||to>today)throw Error('Période d’encaissement invalide');
 const issues:TreasuryIssue[]=[],rows:ReceivableRow[]=[],receipts:ReceiptRow[]=[],futureInvoices:CommercialDocument[]=[],futurePayments:ReceiptRow[]=[],cancelledWithPayments:CommercialDocument[]=[];
 const ids=new Map<string,number>(),numbers=new Set<string>(),paymentIds=new Map<string,string>();let invalid=false;
 const flag=(code:TreasuryIssue['code'],documentId:string,blocking=false)=>{issues.push({code,documentId});if(blocking)invalid=true};
 for(const d of docs)ids.set(d.id,(ids.get(d.id)??0)+1);
 // Detect reused payment identifiers across active and cancelled invoices, never silently deduplicate.
 for(const d of docs){if(d.type!=='FACTURE'||d.status==='DRAFT')continue;for(const p of d.payments){const prior=paymentIds.get(p.id);if(prior!==undefined&&prior!==d.id){flag('DUPLICATE_PAYMENT',d.id,true);flag('DUPLICATE_PAYMENT',prior,true)}paymentIds.set(p.id,d.id)}}
 let billedCents=0,receivedCents=0,receivedPeriodCents=0,remainingCents=0,futureInvoiceCents=0,futurePaymentCents=0;
 const buckets=Object.fromEntries(dueBuckets.map(k=>[k,{count:0,cents:0}])) as Record<DueBucket,{count:number;cents:number}>;
 for(const d of docs){
  if(d.type==='FACTURE'&&d.status==='CANCELLED'&&d.payments.length){cancelledWithPayments.push(d);flag('CANCELLED_WITH_PAYMENTS',d.id)}
  if(!isActive(d))continue;
  if(!d.id||(ids.get(d.id)??0)>1)flag('DUPLICATE_ID',d.id,true);
  const number=d.number.trim().toUpperCase();if(!number||numbers.has(number))flag('DUPLICATE_NUMBER',d.id,true);numbers.add(number);
  const balance=invoiceBalance(d);if(!balance){flag('INVALID_INVOICE',d.id,true);continue}
  let paidThroughToday=0;
  for(const p of d.payments){
   const row={documentId:d.id,paymentId:p.id,date:p.date,method:p.method,amountCents:Math.round(p.amount*100)};
   if(p.date>today){futurePayments.push(row);futurePaymentCents+=row.amountCents;flag('FUTURE_PAYMENT',d.id);continue}
   paidThroughToday+=row.amountCents;receivedCents+=row.amountCents;
   if(p.date>=from&&p.date<=to){receipts.push(row);receivedPeriodCents+=row.amountCents}
  }
  if(d.date>today){futureInvoices.push(d);futureInvoiceCents+=balance.total;flag('FUTURE_INVOICE',d.id);continue}
  billedCents+=balance.total;
  const remaining=balance.total-paidThroughToday;remainingCents+=remaining;
  if(remaining<=0)continue;
  const due=classifyDue(d,today);if(due.bucket==='INVALID_DUE')flag('INVALID_DUE',d.id);
  rows.push({document:d,remainingCents:remaining,receivedCents:paidThroughToday,...due});buckets[due.bucket].count++;buckets[due.bucket].cents+=remaining;
 }
 const bucketTotal=Object.values(buckets).reduce((sum,b)=>sum+b.cents,0);
 if(![billedCents,receivedCents,receivedPeriodCents,remainingCents,futureInvoiceCents,futurePaymentCents,bucketTotal].every(Number.isSafeInteger)||billedCents-receivedCents!==remainingCents||bucketTotal!==remainingCents)flag('UNSAFE_TOTAL','',true);
 rows.sort((a,b)=>dueBuckets.indexOf(a.bucket)-dueBuckets.indexOf(b.bucket)||cmp(a.document.dueDate,b.document.dueDate)||cmp(a.document.date,b.document.date)||cmp(a.document.id,b.document.id));
 const receiptOrder=(a:ReceiptRow,b:ReceiptRow)=>cmp(a.date,b.date)||cmp(a.documentId,b.documentId)||cmp(a.paymentId,b.paymentId);
 receipts.sort(receiptOrder);futurePayments.sort(receiptOrder);
 return{today,period:{from,to},issues,rows,receipts,futureInvoices,futurePayments,cancelledWithPayments,finance:invalid?null:{billedCents,receivedCents,receivedPeriodCents,remainingCents,futureInvoiceCents,futurePaymentCents,buckets}};
}
