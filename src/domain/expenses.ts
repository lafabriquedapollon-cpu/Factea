import type {CommercialDocument,PaymentMethod} from './types.ts';
import {validDate} from './documents.ts';
import {calculate} from './finance.ts';
import {treasurySummary} from './treasury.ts';

export const expenseCategories=['PURCHASE','RENT','UTILITIES','TRANSPORT','SERVICES','OTHER'] as const;
export type ExpenseCategory=typeof expenseCategories[number];
export type ExpensePayment={id:string;date:string;amountCents:number;method:Exclude<PaymentMethod,'UNSPECIFIED'>};
export type Expense={id:string;date:string;label:string;category:ExpenseCategory;supplierId:string;supplierName:string;reference:string;status:'RECORDED'|'VOID';totalCents:number;htCents:number|null;payments:readonly ExpensePayment[]};
export type ExpenseIssue={code:'INVALID_EXPENSE'|'DUPLICATE_EXPENSE'|'DUPLICATE_EXPENSE_PAYMENT'|'DUPLICATE_REFERENCE'|'VOID_WITH_PAYMENTS'|'FUTURE_EXPENSE'|'FUTURE_PAYMENT'|'UNKNOWN_HT'|'UNSAFE_TOTAL';id:string};
const nonnegative=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const methods=['BANK_TRANSFER','CASH','CHECK','CARD','OTHER'];
const norm=(s:string)=>s.trim().normalize('NFC').toUpperCase();
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
const text=(x:unknown):x is string=>typeof x==='string';
export function validExpense(e:Expense):boolean{
 if(!e||!text(e.id)||!e.id.trim()||!validDate(e.date)||!text(e.label)||!e.label.trim()||!expenseCategories.includes(e.category)||!text(e.supplierId)||!text(e.supplierName)||!text(e.reference)||!['RECORDED','VOID'].includes(e.status)||!nonnegative(e.totalCents)||e.totalCents===0||!(e.htCents===null||(nonnegative(e.htCents)&&e.htCents<=e.totalCents))||!Array.isArray(e.payments))return false;
 if(e.supplierId&&!e.supplierName.trim())return false;
 let paid=0;const ids=new Set<string>();
 for(const p of e.payments){if(!p||!text(p.id)||!p.id.trim()||ids.has(p.id)||!validDate(p.date)||p.date<e.date||!nonnegative(p.amountCents)||!p.amountCents||!methods.includes(p.method))return false;ids.add(p.id);paid+=p.amountCents;if(!Number.isSafeInteger(paid)||paid>e.totalCents)return false}
 return true;
}
/** Internal management snapshot. Not bookkeeping, a tax calculation or bank balance. */
export function expenseSummary(expenses:readonly Expense[],today:string,period:{from?:string;to?:string}={}){
 const from=period.from??'0001-01-01',to=period.to??today;
 if(!validDate(today)||!validDate(from)||!validDate(to)||from>to||to>today)throw Error('Période invalide');
 const issues:ExpenseIssue[]=[],ids=new Set<string>(),payments=new Set<string>(),refs=new Set<string>();
 const suppliers=new Map<string,{supplierId:string;totalCents:number;paidCents:number;remainingCents:number}>();
 const categories=Object.fromEntries(expenseCategories.map(c=>[c,0])) as Record<ExpenseCategory,number>;
 let blocked=false,recordedCents=0,paidCents=0,remainingCents=0,periodExpenseCents=0,periodPaidCents=0,periodHTCents=0,unknownHT=0;
 const flag=(code:ExpenseIssue['code'],id:string,block=false)=>{issues.push({code,id});if(block)blocked=true};
 for(const e of expenses){
  if(!validExpense(e)){flag('INVALID_EXPENSE',e?.id??'',true);continue}
  if(ids.has(e.id))flag('DUPLICATE_EXPENSE',e.id,true);ids.add(e.id);
  for(const p of e.payments){if(payments.has(p.id))flag('DUPLICATE_EXPENSE_PAYMENT',e.id,true);payments.add(p.id)}
  if(e.status==='VOID'){if(e.payments.length)flag('VOID_WITH_PAYMENTS',e.id,true);continue}
  if(e.supplierId&&e.reference.trim()){const key=JSON.stringify([e.supplierId,norm(e.reference)]);if(refs.has(key))flag('DUPLICATE_REFERENCE',e.id,true);refs.add(key)}
  if(e.date>today){flag('FUTURE_EXPENSE',e.id);for(const p of e.payments)flag('FUTURE_PAYMENT',e.id);continue}
  let paid=0;
  for(const p of e.payments){if(p.date>today){flag('FUTURE_PAYMENT',e.id);continue}paid+=p.amountCents;if(p.date>=from&&p.date<=to)periodPaidCents+=p.amountCents}
  recordedCents+=e.totalCents;paidCents+=paid;remainingCents+=e.totalCents-paid;
  if(e.date>=from&&e.date<=to){periodExpenseCents+=e.totalCents;categories[e.category]+=e.totalCents;if(e.htCents===null){unknownHT++;flag('UNKNOWN_HT',e.id)}else periodHTCents+=e.htCents}
  if(e.supplierId){const row=suppliers.get(e.supplierId)??{supplierId:e.supplierId,totalCents:0,paidCents:0,remainingCents:0};row.totalCents+=e.totalCents;row.paidCents+=paid;row.remainingCents+=e.totalCents-paid;suppliers.set(e.supplierId,row)}
 }
 const amounts=[recordedCents,paidCents,remainingCents,periodExpenseCents,periodPaidCents,periodHTCents,...Object.values(categories),...Array.from(suppliers.values()).flatMap(s=>[s.totalCents,s.paidCents,s.remainingCents])];
 if(!amounts.every(nonnegative)||recordedCents-paidCents!==remainingCents||Object.values(categories).reduce((a,b)=>a+b,0)!==periodExpenseCents)flag('UNSAFE_TOTAL','',true);
 return {period:{from,to},issues,finance:blocked?null:{recordedCents,paidCents,remainingCents,periodExpenseCents,periodPaidCents,periodHTCents:unknownHT?null:periodHTCents,unknownHT,categories,suppliers:[...suppliers.values()].sort((a,b)=>compare(a.supplierId,b.supplierId))}};
}
/** Recorded inflows minus recorded outflows; invoiced HT minus explicitly recorded expense HT.
 * Neither metric is a bank balance, profit, VAT recovery or historical accounting reconstruction. */
export function managementSummary(docs:readonly CommercialDocument[],expenses:readonly Expense[],today:string,period:{from?:string;to?:string}={}){
 const income=treasurySummary(docs,today,period),out=expenseSummary(expenses,today,period);
 const {from,to}=income.period;
 let invoicedHTCents=0;
 for(const d of docs)if(d.type==='FACTURE'&&['FINALIZED','PAID'].includes(d.status)&&d.date>=from&&d.date<=to)invoicedHTCents+=Math.round(calculate(d).totalHT*100);
 const cash=income.finance&&out.finance?income.finance.receivedPeriodCents-out.finance.periodPaidCents:null;
 const difference=income.finance&&out.finance&&out.finance.periodHTCents!==null&&Number.isSafeInteger(invoicedHTCents)?invoicedHTCents-out.finance.periodHTCents:null;
 return {income,out,recordedCashDifferenceCents:cash!==null&&Number.isSafeInteger(cash)?cash:null,invoicedHTLessRecordedExpenseHTCents:difference!==null&&Number.isSafeInteger(difference)?difference:null};
}
