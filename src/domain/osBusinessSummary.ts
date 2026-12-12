import {assistantNorm,MAX_COMMAND_LENGTH} from './smartAssistant.ts';
import {assistantPeriod} from './assistantFinance.ts';
import {treasurySummary} from './treasury.ts';
import {expenseSummary,type Expense} from './expenses.ts';
import {storedModuleSettings} from './modules.ts';
import type {CommercialDocument} from './types.ts';
import type {AgendaSnapshot} from './osAgenda.ts';
import type {Insight,InsightResult} from './osIntelligence.ts';
export type SummaryPeriod='TODAY'|'MONTH'|'YEAR';
export type SummaryCommand={status:'READY';period:SummaryPeriod}|{status:'CLARIFY'}|{status:'UNSUPPORTED'};
/** Closed grammar, separate from the legacy assistant until the OS17 UI integrates it. */
export function parseOsSummaryCommand(raw:string):SummaryCommand{
 if(typeof raw!=='string'||raw.length>MAX_COMMAND_LENGTH||/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(raw))return{status:'UNSUPPORTED'};
 const s=assistantNorm(raw).replace(/[?!]+$/,'').trim();
 if(['synthese','bilan'].includes(s))return{status:'CLARIFY'};
 const m=s.match(/^(?:synthese|bilan) (du jour|aujourd'hui|ce mois|cette annee)$/);
 return m?{status:'READY',period:m[1]==='ce mois'?'MONTH':m[1]==='cette annee'?'YEAR':'TODAY'}:{status:'UNSUPPORTED'};
}
export type SummaryMetricId='RECEIPTS'|'RECEIVABLES'|'OVERDUE'|'EXPENSES'|'SUPPLIER_DUE'|'CASH_DIFFERENCE';
type MetricState={status:'READY';cents:number}|{status:'DISABLED'|'INVALID'};
export type SummaryMetric={id:SummaryMetricId;source:'R13'|'R14'|'R13+R14';scope:'PERIOD'|'CURRENT';basis:string}&MetricState;
export type BusinessSummary={today:string;period:SummaryPeriod;from:string;to:string;currency:'MAD';assistantEnabled:boolean;metrics:SummaryMetric[];warnings:{source:'R13'|'R14';code:string}[]};
export type BusinessAgenda=AgendaSnapshot&{summary:BusinessSummary};
const safe=(value:number|null|undefined,enabled:boolean):MetricState=>!enabled?{status:'DISABLED'}:typeof value==='number'&&Number.isSafeInteger(value)?{status:'READY',cents:value}:{status:'INVALID'};
export function summarizeOsBusiness(input:{documents:readonly CommercialDocument[];expenses:readonly Expense[];modules?:unknown},today:string,period:SummaryPeriod):BusinessSummary{
 if(period!=='TODAY'&&period!=='MONTH'&&period!=='YEAR')throw Error('Période non prise en charge.');
 const p=assistantPeriod(period,today);if(!p)throw Error('Date invalide.');
 const m=storedModuleSettings(input.modules).enabled;
 const income=m.finance?treasurySummary(input.documents,today,p):null,out=m.expenses?expenseSummary(input.expenses,today,p):null;
 const i=income?.finance,e=out?.finance;
 const metric=(id:SummaryMetricId,source:SummaryMetric['source'],scope:SummaryMetric['scope'],basis:string,value:number|null|undefined,enabled:boolean):SummaryMetric=>({id,source,scope,basis,...safe(value,enabled)});
 const warnings:BusinessSummary['warnings']=[];
 for(const code of [...new Set(income?.issues.map(x=>x.code)??[])].sort())warnings.push({source:'R13',code});
 for(const code of [...new Set(out?.issues.map(x=>x.code)??[])].sort())warnings.push({source:'R14',code});
 return {today,period,from:p.from,to:p.to,currency:'MAD',assistantEnabled:m.assistant,metrics:[
  metric('RECEIPTS','R13','PERIOD','Règlements clients enregistrés sur la période, TTC.',i?.receivedPeriodCents,m.finance),
  metric('RECEIVABLES','R13','CURRENT','Reste dû des factures actives à la date de situation, TTC.',i?.remainingCents,m.finance),
  metric('OVERDUE','R13','CURRENT','Créances à échéance valide strictement dépassée, TTC.',i?.buckets.OVERDUE.cents,m.finance),
  metric('EXPENSES','R14','PERIOD','Dépenses enregistrées selon leur date, TTC.',e?.periodExpenseCents,m.expenses),
  metric('SUPPLIER_DUE','R14','CURRENT','Reste à régler des dépenses enregistrées, TTC.',e?.remainingCents,m.expenses),
  metric('CASH_DIFFERENCE','R13+R14','PERIOD','Encaissements moins règlements fournisseurs enregistrés ; ni bénéfice ni solde bancaire.',i&&e?i.receivedPeriodCents-e.periodPaidCents:null,m.finance&&m.expenses)
 ],warnings};
}
export type GuidedInsight=Insight&{label:string;title:string;action:'OPEN_AGENDA'|'OPEN_FINANCE'};
/** Advisory navigation only. No direct target mutation or auto-finalization. */
export function contextualizeOsInsights(agenda:AgendaSnapshot,result:Extract<InsightResult,{status:'READY'}>):GuidedInsight[]{
 if(agenda.today!==result.today||agenda.revision!==result.revision||agenda.finance!==result.finance)throw Error('Synthèse obsolète.');
 const index=new Map(agenda.items.map(row=>[JSON.stringify([row.kind,row.id]),row]));
 return result.items.map(item=>{
  const row=index.get(JSON.stringify([item.target.kind,item.target.id]));
  if(!row)throw Error('Source indisponible.');
  if(row.kind==='REMINDER'){
   if(item.code!=='REMINDER_DUE'||row.status!=='OPEN'||row.availability!=='ACTIVE'||row.dueDate!==item.dueDate)throw Error('Rappel modifié.');
   return {...item,label:row.label,title:row.reason||'Rappel sans motif',action:'OPEN_AGENDA'};
  }
  if(agenda.finance!=='READY'||item.code==='REMINDER_DUE'||row.remainingCents!==item.remainingCents||(item.dueDate!==null&&row.dueDate!==item.dueDate))throw Error('Échéance modifiée.');
  return {...item,label:row.label,title:row.number,action:'OPEN_FINANCE'};
 });
}
