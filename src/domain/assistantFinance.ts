import type {CommercialDocument} from './types.ts';
import type {Expense} from './expenses.ts';
import type {FinancialMetric,Period,AssistantIntent} from './smartAssistant.ts';
import {validDate} from './documents.ts';
import {treasurySummary} from './treasury.ts';
import {expenseSummary,managementSummary} from './expenses.ts';
type Query=Extract<AssistantIntent,{kind:'FINANCE'}>;
export type AssistantFinanceResult={ok:false;reason:string}|{ok:true;metric:FinancialMetric;label:string;basis:string;source:'R13'|'R14'|'R13+R14';cents:number;currency:'MAD';from:string|null;to:string;warnings:string[]};
const current=['UNPAID','OVERDUE','SUPPLIER_DUE'];
const flows=['RECEIPTS','EXPENSES','CASH_DIFFERENCE'];
export function assistantPeriod(period:Period,today:string):{from:string;to:string}|null{
 if(!validDate(today))return null;
 switch(period){case 'TODAY':return{from:today,to:today};case 'MONTH':return{from:today.slice(0,7)+'-01',to:today};case 'YEAR':return{from:today.slice(0,4)+'-01-01',to:today};case 'ALL':case 'CURRENT':return{from:'0001-01-01',to:today};default:return null}
}
/** Answers only recorded metrics, never a tax, bank balance or profit estimate. */
export function answerFinance(query:Query,docs:readonly CommercialDocument[],expenses:readonly Expense[],today:string):AssistantFinanceResult{
 const bad=(reason:string):AssistantFinanceResult=>({ok:false,reason});
 if(!query||query.kind!=='FINANCE'||(!current.includes(query.metric)&&!flows.includes(query.metric)))return bad('Indicateur non pris en charge.');
 if(current.includes(query.metric)!==(query.period==='CURRENT'))return bad('Période incompatible avec cet indicateur.');
 const p=assistantPeriod(query.period,today);if(!p)return bad('Date ou période invalide.');
 const warnings:string[]=[];let cents:number|null=null,label='',basis='',source:'R13'|'R14'|'R13+R14'='R13';
 try{
 const warnIncome=(s:ReturnType<typeof treasurySummary>)=>{if(s.cancelledWithPayments.length)warnings.push(s.cancelledWithPayments.length+' facture(s) annulée(s) avec règlements exclue(s).');if(s.futureInvoices.length||s.futurePayments.length)warnings.push('Factures et règlements futurs exclus.');if(s.issues.some(x=>x.code==='INVALID_DUE')||s.rows.some(x=>x.bucket==='UNDATED'))warnings.push('Échéances absentes ou invalides : non classées en retard.');};
 const warnOut=(s:ReturnType<typeof expenseSummary>)=>{if(s.issues.some(x=>x.code==='FUTURE_EXPENSE'||x.code==='FUTURE_PAYMENT'))warnings.push('Dépenses et règlements futurs exclus.');};
 if(query.metric==='CASH_DIFFERENCE'){const s=managementSummary(docs,expenses,today,p);warnIncome(s.income);warnOut(s.out);cents=s.recordedCashDifferenceCents;label='Écart des flux enregistrés';basis='Règlements clients moins règlements fournisseurs, TTC ; ni solde bancaire ni bénéfice.';source='R13+R14'}
 else if(query.metric==='EXPENSES'||query.metric==='SUPPLIER_DUE'){const s=expenseSummary(expenses,today,p);warnOut(s);cents=s.finance?(query.metric==='EXPENSES'?s.finance.periodExpenseCents:s.finance.remainingCents):null;label=query.metric==='EXPENSES'?'Dépenses enregistrées TTC':'Reste à régler TTC';basis=query.metric==='EXPENSES'?'Date de dépense, TTC.':'Situation courante, toutes dépenses enregistrées, même sans fournisseur associé.';source='R14'}
 else{const s=treasurySummary(docs,today,p);warnIncome(s);cents=s.finance?(query.metric==='RECEIPTS'?s.finance.receivedPeriodCents:query.metric==='UNPAID'?s.finance.remainingCents:s.finance.buckets.OVERDUE.cents):null;label=query.metric==='RECEIPTS'?'Encaissements enregistrés TTC':query.metric==='UNPAID'?'Reste à encaisser TTC':'Créances en retard TTC';basis=query.metric==='RECEIPTS'?'Date du règlement client ; factures actuellement actives.':query.metric==='UNPAID'?'Situation courante, factures actives.':'Situation courante, échéance valide strictement antérieure à la date de situation.'}
 }catch{return bad('Données incohérentes : résultat indisponible.')}
 if(cents===null||!Number.isSafeInteger(cents))return bad('Données financières incohérentes : résultat indisponible.');
 return{ok:true,metric:query.metric,label,basis,source,cents,currency:'MAD',from:query.period==='CURRENT'?null:p.from,to:p.to,warnings};
}
