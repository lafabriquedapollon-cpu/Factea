import type {CommercialDocument} from './types.ts';
import type {Expense,ExpenseCategory} from './expenses.ts';
import {expenseCategories,managementSummary} from './expenses.ts';
import {validDate} from './documents.ts';
import {csvText} from './receiptReport.ts';
export const expenseCategoryLabels:Record<ExpenseCategory,string>={PURCHASE:'Achats',RENT:'Loyer',UTILITIES:'Charges',TRANSPORT:'Transport',SERVICES:'Services',OTHER:'Autres'};
export type ManagementMetric={key:string;label:string;basis:string;cents:number|null};
export type ManagementReportData={ok:true;from:string;to:string;today:string;metrics:ManagementMetric[];categories:ManagementMetric[];unknownHT:number;excludedCancelled:number;futurePayments:number;futureExpenses:number;futureInvoices:number;futureExpensePayments:number}|{ok:false;reason:string};
export function managementReport(docs:readonly CommercialDocument[],expenses:readonly Expense[],today:string,from:string,to:string):ManagementReportData{
 if(!validDate(today)||!validDate(from)||!validDate(to)||from>to||to>today)return{ok:false,reason:'Période invalide : dates dans l’ordre et au plus tard aujourd’hui.'};
 const s=managementSummary(docs,expenses,today,{from,to}),i=s.income.finance,o=s.out.finance;
 if(!i||!o)return{ok:false,reason:'Données financières incohérentes : synthèse et export indisponibles.'};
 const metrics:ManagementMetric[]=[
 {key:'in',label:'Encaissements enregistrés',basis:'Date du règlement client · TTC',cents:i.receivedPeriodCents},
 {key:'out',label:'Décaissements enregistrés',basis:'Date du règlement fournisseur · TTC',cents:o.periodPaidCents},
 {key:'cash',label:'Écart des flux enregistrés',basis:'Encaissements moins décaissements · TTC',cents:s.recordedCashDifferenceCents},
 {key:'expenseTTC',label:'Dépenses enregistrées TTC',basis:'Date de la dépense',cents:o.periodExpenseCents},
 {key:'expenseHT',label:'Dépenses enregistrées HT',basis:'Date de la dépense · HT explicitement renseigné',cents:o.periodHTCents},
 {key:'differenceHT',label:'Écart HT indicatif',basis:'Factures actives HT moins dépenses HT enregistrées',cents:s.invoicedHTLessRecordedExpenseHTCents},
 {key:'receivables',label:'Reste à encaisser',basis:'Situation courante toutes périodes · TTC',cents:i.remainingCents},
 {key:'payables',label:'Reste à régler',basis:'Situation courante toutes périodes · TTC',cents:o.remainingCents}];
 return{ok:true,today,from,to,metrics,categories:expenseCategories.map(k=>({key:k,label:expenseCategoryLabels[k],basis:'Date de la dépense · TTC',cents:o.categories[k]})),unknownHT:o.unknownHT,excludedCancelled:s.income.cancelledWithPayments.length,futurePayments:s.income.futurePayments.length,futureInvoices:s.income.futureInvoices.length,futureExpenses:s.out.issues.filter(x=>x.code==='FUTURE_EXPENSE').length,futureExpensePayments:s.out.issues.filter(x=>x.code==='FUTURE_PAYMENT').length};
}
export function decimalMad(cents:number){if(!Number.isSafeInteger(cents))throw Error('Montant non sûr');const n=BigInt(cents),a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n).toString()+','+(a%100n).toString().padStart(2,'0')}
/** Summary, not a transaction ledger; rows overlap and must never be summed. Numeric cells are generated from safe integer cents only. */
export function managementCsv(r:Extract<ManagementReportData,{ok:true}>){
 const row=(cells:string[])=>cells.map(csvText).join(';');
 const header=row(['Section','Indicateur','Base','Du','Au','Montant MAD','Statut']);
 const lines=[...r.metrics.map(m=>({section:'Synthèse',m})),...r.categories.map(m=>({section:'Ventilation TTC',m}))].map(({section,m})=>[row([section,m.label,m.basis,m.key==='receivables'||m.key==='payables'?'Toutes périodes':r.from,m.key==='receivables'||m.key==='payables'?r.today:r.to]),m.cents===null?'""':'"'+decimalMad(m.cents)+'"',csvText(m.cents===null?'Indisponible':'Enregistré')].join(';'));
 const notes=[['Périmètre','Vue de gestion interne : lignes non additives, ni bénéfice comptable ni solde bancaire'],['HT inconnu',String(r.unknownHT)],['Factures annulées avec règlements exclues',String(r.excludedCancelled)],['Règlements clients futurs exclus',String(r.futurePayments)],['Factures futures exclues',String(r.futureInvoices)],['Dépenses futures exclues',String(r.futureExpenses)],['Règlements fournisseurs futurs exclus',String(r.futureExpensePayments)]].map(([label,note])=>row(['Note',label,note,r.from,r.to,'','']));
 return '\uFEFF'+[header,...lines,...notes].join('\r\n')+'\r\n';
}
