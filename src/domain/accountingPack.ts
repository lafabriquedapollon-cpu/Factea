import type {CommercialDocument,PaymentMethod} from './types.ts';
import type {Expense} from './expenses.ts';
import {expenseSummary} from './expenses.ts';
import {treasurySummary} from './treasury.ts';
import {invoiceBalance} from './dashboard.ts';
import {calculate} from './finance.ts';
import {validDate} from './documents.ts';

export type SalesRow={id:string;number:string;date:string;client:string;clientId:string;clientIce:string;clientIfNumber:string;status:'FINALIZED'|'PAID';htCents:number;vatCents:number;ttcCents:number};
export type PurchaseRow={id:string;date:string;label:string;category:Expense['category'];supplierId:string;supplierName:string;reference:string;htCents:number|null;ttcCents:number};
export type SettlementRow={id:string;documentId:string;reference:string;party:string;date:string;method:PaymentMethod;amountCents:number};
export type AccountingIssue={kind:'CANCELLED_INVOICE'|'CANCELLED_WITH_PAYMENT'|'VOID_EXPENSE'|'UNKNOWN_HT'|'FUTURE_INVOICE'|'FUTURE_CLIENT_PAYMENT'|'FUTURE_EXPENSE'|'FUTURE_SUPPLIER_PAYMENT'|'UNSPECIFIED_PAYMENT';id:string;date:string;reference:string;amountCents:number|null};
export type AccountingPack={schema:1;currency:'MAD';basis:'CURRENT_RECORDED_STATE';from:string;to:string;today:string;sales:SalesRow[];purchases:PurchaseRow[];receipts:SettlementRow[];disbursements:SettlementRow[];issues:AccountingIssue[];totals:{salesHTCents:number;salesVATCents:number;salesTTCCents:number;purchasesHTCents:number|null;purchasesTTCCents:number;receiptsCents:number;disbursementsCents:number;unknownPurchaseHTCount:number}};
export type AccountingResult={ok:true;pack:AccountingPack}|{ok:false;reason:string};
const methods=new Set<PaymentMethod>(['CASH','BANK_TRANSFER','CHECK','CARD','OTHER','UNSPECIFIED']);
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
function requireValid(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message)}
function cents(n:number){const v=Math.round(n*100);requireValid(Number.isFinite(n)&&n>=0&&Number.isSafeInteger(v),'Montant non sûr');return v}
function sum(rows:readonly number[]){let n=0;for(const x of rows){requireValid(Number.isSafeInteger(x)&&x>=0,'Montant non sûr');n+=x;requireValid(Number.isSafeInteger(n),'Total non sûr')}return n}
const order=<T extends {date:string;id:string}>(rows:T[])=>rows.sort((a,b)=>cmp(a.date,b.date)||cmp(a.id,b.id));
/** Read-only transfer dataset. Dates are civil/inclusive; invoices and expenses by document date,
 * payments by their own date, independently of document date. Current status, not historical
 * reconstruction. No journal entries, tax recovery, fiscal accounts or automatic correction. */
export function accountingPack(docs:readonly CommercialDocument[],expenses:readonly Expense[],today:string,from:string,to:string):AccountingResult{
 try{
  requireValid(validDate(today)&&validDate(from)&&validDate(to)&&from<=to&&to<=today,'Période invalide');
  const income=treasurySummary(docs,today,{from,to}),out=expenseSummary(expenses,today,{from,to});
  requireValid(income.finance&&out.finance,'Données financières incohérentes');
  const inPeriod=(date:string)=>date>=from&&date<=to;
  const sales:SalesRow[]=[],purchases:PurchaseRow[]=[],receipts:SettlementRow[]=[],disbursements:SettlementRow[]=[],issues:AccountingIssue[]=[];
  const issue=(kind:AccountingIssue['kind'],id:string,date:string,reference:string,amountCents:number|null=null)=>issues.push({kind,id,date,reference,amountCents});
  const ids=new Set<string>(),numbers=new Set<string>(),paymentIds=new Set<string>();
  for(const d of docs){
   requireValid(d.id&&!ids.has(d.id),'Identifiant document dupliqué ou absent');ids.add(d.id);
   if(d.type!=='FACTURE'||d.status==='DRAFT')continue;
   requireValid(['FINALIZED','PAID','CANCELLED'].includes(d.status),'Statut facture invalide');
   const number=d.number.trim().normalize('NFC').toUpperCase();
   requireValid(number&&!numbers.has(number),'Numéro facture absent ou dupliqué');numbers.add(number);
   const balance=invoiceBalance(d.status==='CANCELLED'?{...d,status:'FINALIZED'}:d);
   requireValid(balance,'Facture incohérente');
   const t=calculate(d),ht=cents(t.totalHT),vat=cents(t.totalVAT),ttc=cents(t.totalTTC);
   requireValid(sum([ht,vat])===ttc&&ttc===balance.total,'Total facture incohérent');
   for(const p of d.payments){
    requireValid(methods.has(p.method)&&!paymentIds.has(p.id),'Règlement client invalide ou dupliqué');paymentIds.add(p.id);
    if(d.status==='CANCELLED'){
     if(inPeriod(d.date)||inPeriod(p.date))issue('CANCELLED_WITH_PAYMENT',p.id,p.date,d.number,cents(p.amount));
     continue;
    }
    if(p.date>today){issue('FUTURE_CLIENT_PAYMENT',p.id,p.date,d.number,cents(p.amount));continue}
    if(inPeriod(p.date)){
     receipts.push({id:p.id,documentId:d.id,reference:d.number,party:d.client,date:p.date,method:p.method,amountCents:cents(p.amount)});
     if(p.method==='UNSPECIFIED')issue('UNSPECIFIED_PAYMENT',p.id,p.date,d.number,cents(p.amount));
    }
   }
   if(d.status==='CANCELLED'){if(inPeriod(d.date)||d.payments.some(p=>inPeriod(p.date)))issue('CANCELLED_INVOICE',d.id,d.date,d.number,ttc);continue}
   if(d.date>today){issue('FUTURE_INVOICE',d.id,d.date,d.number,ttc);continue}
   if(inPeriod(d.date))sales.push({id:d.id,number:d.number,date:d.date,client:d.client,clientId:d.clientId,clientIce:d.clientIce,clientIfNumber:d.clientIfNumber,status:d.status,htCents:ht,vatCents:vat,ttcCents:ttc});
  }
  for(const e of expenses){
   if(e.status==='VOID'){if(inPeriod(e.date))issue('VOID_EXPENSE',e.id,e.date,e.reference,e.totalCents);continue}
   if(e.date>today)issue('FUTURE_EXPENSE',e.id,e.date,e.reference,e.totalCents);
   else if(inPeriod(e.date)){
    purchases.push({id:e.id,date:e.date,label:e.label,category:e.category,supplierId:e.supplierId,supplierName:e.supplierName,reference:e.reference,htCents:e.htCents,ttcCents:e.totalCents});
    if(e.htCents===null)issue('UNKNOWN_HT',e.id,e.date,e.reference);
   }
   for(const p of e.payments){if(p.date>today){issue('FUTURE_SUPPLIER_PAYMENT',p.id,p.date,e.reference,p.amountCents);continue}
    if(inPeriod(p.date))disbursements.push({id:p.id,documentId:e.id,reference:e.reference,party:e.supplierName,date:p.date,method:p.method,amountCents:p.amountCents});
   }
  }
  const unknownPurchaseHTCount=purchases.filter(r=>r.htCents===null).length;
  const totals={salesHTCents:sum(sales.map(r=>r.htCents)),salesVATCents:sum(sales.map(r=>r.vatCents)),salesTTCCents:sum(sales.map(r=>r.ttcCents)),purchasesHTCents:unknownPurchaseHTCount?null:sum(purchases.map(r=>r.htCents!)),purchasesTTCCents:sum(purchases.map(r=>r.ttcCents)),receiptsCents:sum(receipts.map(r=>r.amountCents)),disbursementsCents:sum(disbursements.map(r=>r.amountCents)),unknownPurchaseHTCount};
  requireValid(sum([totals.salesHTCents,totals.salesVATCents])===totals.salesTTCCents&&totals.receiptsCents===income.finance.receivedPeriodCents&&totals.purchasesHTCents===out.finance.periodHTCents&&totals.purchasesTTCCents===out.finance.periodExpenseCents&&totals.disbursementsCents===out.finance.periodPaidCents&&unknownPurchaseHTCount===out.finance.unknownHT,'Rapprochement incohérent');
  return{ok:true,pack:{schema:1,currency:'MAD',basis:'CURRENT_RECORDED_STATE',from,to,today,sales:order(sales),purchases:order(purchases),receipts:order(receipts),disbursements:order(disbursements),issues:issues.sort((a,b)=>cmp(a.date,b.date)||cmp(a.kind,b.kind)||cmp(a.id,b.id)),totals}};
 }catch(e){return{ok:false,reason:e instanceof Error?e.message:'Données financières incohérentes'}}
}
