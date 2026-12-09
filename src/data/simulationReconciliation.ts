// SC-L10D: read-only reconciliation of one immutable forecast against explicitly mapped records.
// No accounting reconstruction, tax certification, cross-simulation allocation or network sync.
import {record,list,description,identifier,fail} from '../domain/smartCalculator/inputs.ts';
import {readCanonical} from '../domain/smartCalculator/models.ts';
import {parseSimulationRegistry} from '../domain/smartCalculator/registry.ts';
import {explainBusiness} from '../domain/smartCalculator/scenarios.ts';
import {evaluateBusiness} from '../domain/smartCalculator/businessModels.ts';
import {validDate,recordedInvoiceBalance} from '../domain/documents.ts';
import {safeCalculatedTotals,safeMoneyCents} from '../domain/finance.ts';
import {treasurySummary} from '../domain/treasury.ts';
import {parseLedger,type Ledger} from './expenseLedger.ts';
import {storedModuleSettings} from '../domain/modules.ts';
import type {CommercialDocument} from '../domain/types.ts';
type Workspace={documents:readonly CommercialDocument[];ledger:Ledger;modules:unknown;today:string};
type Post={id:string;kind:'REVENUE'|'COST'|'RECOVERABLE';forecastMinor:string;forecastCashMinor:string|null};
const sum=(xs:bigint[])=>xs.reduce((n,x)=>n+x,0n);
const diff=(actual:string|null,forecast:string)=>actual===null?null:(BigInt(actual)-BigInt(forecast)).toString();
const idOf=(x:unknown)=>description(x);
const deny=()=>fail('SC_RECONCILE_MAPPING');
const unique=(xs:string[])=>{if(new Set(xs).size!==xs.length)deny();return xs;};
export function reconciliationPlan(registry:unknown,id:unknown,revision:unknown,input:unknown,workspace:Workspace){
 const modules=storedModuleSettings(workspace.modules);
 if(!modules.enabled.assistant||!modules.enabled.finance||!modules.enabled.expenses)return fail('SC_RECONCILE_MODULE_DISABLED');
 const ledger=parseLedger(workspace.ledger),documents=workspace.documents;
 const r=parseSimulationRegistry(registry),sid=identifier(id),s=r.simulations.find(v=>v.id===sid),v=s?.versions.find(v=>v.revision===revision);
 if(!v)return fail('SC_RECONCILE_UNVALIDATED');
 const wrapper=record(readCanonical(v.wire),['schema','kind','input','output']),central=record(wrapper.input,['schema','central','favorable','adverse']).central;
 const explanation=explainBusiness(central),business=evaluateBusiness(central),t=explanation.totals,start=business.cash.start,end=business.cash.end;
 if(t.currency!=='MAD'||t.scale!==2)return fail('SC_RECONCILE_CURRENCY');
 const q=record(input,['asOf','mappings','cashCoverageReviewed']),asOf=q.asOf;
 if(typeof asOf!=='string'||!validDate(asOf)||!validDate(workspace.today)||asOf>workspace.today||asOf<start||typeof q.cashCoverageReviewed!=='boolean')return fail('SC_RECONCILE_DATE');
 const through=asOf<end?asOf:end,within=(date:string)=>date>=start&&date<=through;
 if(!treasurySummary(documents,asOf,{from:start,to:through}).finance)return fail('SC_RECONCILE_INVOICE_WORKSPACE');
 if(documents.some(d=>d.type==='FACTURE'&&d.status==='CANCELLED'&&d.payments.some(p=>within(p.date))))return fail('SC_RECONCILE_CANCELLED_PAYMENT');
 const revenue:Post[]=business.lines?business.lines.map(l=>({id:'REVENUE:'+l.id,kind:'REVENUE',forecastMinor:l.revenueMinor,forecastCashMinor:null})):
  [{id:'REVENUE:LOT',kind:'REVENUE',forecastMinor:t.revenueMinor,forecastCashMinor:null}];
 const costs:Post[]=explanation.sources.map(x=>({id:'SOURCE:'+x.sourceId,kind:x.role==='RECOVERABLE'?'RECOVERABLE':'COST',forecastMinor:x.role==='RECOVERABLE'?'0':x.allocatedMinor,forecastCashMinor:x.allocatedMinor}));
 const posts=[...revenue,...costs];
 if(sum(revenue.map(x=>BigInt(x.forecastMinor)))!==BigInt(t.revenueMinor)||sum(costs.map(x=>BigInt(x.forecastMinor)))!==BigInt(t.costMinor))return fail('SC_RECONCILE_FORECAST');
 const mappings=list(q.mappings,100).map(raw=>{
  const x=record(raw,['postId','complete','records']),postId=idOf(x.postId),post=posts.find(p=>p.id===postId);
  if(!post||typeof x.complete!=='boolean')return deny();
  const records=list(x.records,100).map(raw=>{
   const z=record(raw,['id','basis','evidence']),rid=idOf(z.id),evidence=description(z.evidence),basis=z.basis;
   if(post.kind==='REVENUE'?basis!=='INVOICED_HT':post.kind==='RECOVERABLE'?basis!=='RECOVERABLE_ONLY'&&basis!=='UNKNOWN':!['HT','TTC','UNKNOWN'].includes(String(basis)))return deny();
   if(typeof basis!=='string')return deny();
   return {id:rid,basis,evidence};
  });
  if(x.complete&&records.length===0)return deny();
  return {postId,complete:x.complete,records};
 });
 unique(mappings.map(x=>x.postId));
 const selectedInvoices=new Set<string>(),selectedExpenses=new Set<string>(),payments=new Set<string>();
 const events:{id:string;date:string;kind:'IN'|'OUT';amount:bigint}[]=[];
 let outputVatPresent=false,recordOutsidePeriod=false;
 const addPayment=(id:string,date:string,kind:'IN'|'OUT',amount:number)=>{
  if(payments.has(id))return fail('SC_RECONCILE_DUPLICATE_PAYMENT');payments.add(id);
  if(within(date))events.push({id,date,kind,amount:BigInt(amount)});
  else if(date<=asOf)recordOutsidePeriod=true;
 };
 const rows=posts.map(post=>{
  const m=mappings.find(x=>x.postId===post.id);let known=0n,unknown=false;
  const actual=m?.records.map(a=>{
   if(post.kind==='REVENUE'){
    if(selectedInvoices.has(a.id))return deny();selectedInvoices.add(a.id);
    const found=documents.filter(d=>d.id===a.id),d=found[0];
    if(found.length!==1||d.type!=='FACTURE'||!['FINALIZED','PAID'].includes(d.status)||!within(d.date)||!recordedInvoiceBalance(d))return deny();
    const totals=safeCalculatedTotals(d),ht=safeMoneyCents(totals.totalHT),vat=safeMoneyCents(totals.totalVAT);
    known+=BigInt(ht);if(vat!==0)outputVatPresent=true;
    for(const p of d.payments)addPayment(p.id,p.date,'IN',safeMoneyCents(p.amount));
    return {...a,source:'R13_INVOICE',number:d.number,date:d.date,observedMinor:String(ht),totalTtcMinor:String(safeMoneyCents(totals.totalTTC))};
   }
   if(selectedExpenses.has(a.id))return deny();selectedExpenses.add(a.id);
   const found=ledger.expenses.filter(e=>e.id===a.id),e=found[0];
   if(found.length!==1||e.status!=='RECORDED'||!within(e.date))return deny();
   if(a.basis==='RECOVERABLE_ONLY'&&e.htCents!==0)return deny();
   const amount=a.basis==='HT'?e.htCents:a.basis==='TTC'?e.totalCents:a.basis==='RECOVERABLE_ONLY'?0:null;
   if(amount===null)unknown=true;else known+=BigInt(amount);
   for(const p of e.payments)addPayment(p.id,p.date,'OUT',p.amountCents);
   return {...a,source:'R14_EXPENSE',date:e.date,observedMinor:amount===null?null:String(amount),totalTtcMinor:String(e.totalCents)};
  })??[];
  const complete=m?.complete===true&&actual.length>0&&!unknown&&asOf>=end;
  const observedMinor=actual.length>0&&!unknown?known.toString():null;
  return {...post,actual,observedMinor,complete,deltaMinor:complete?diff(observedMinor,post.forecastMinor):null,status:complete?'REVIEWED_COMPLETE':actual.length?'PARTIAL_OR_UNKNOWN':'UNMATCHED'};
 });
 const eligibleInvoices=documents.filter(d=>d.type==='FACTURE'&&['FINALIZED','PAID'].includes(d.status)&&within(d.date)).map(d=>d.id);
 const eligibleExpenses=ledger.expenses.filter(e=>e.status==='RECORDED'&&within(e.date)).map(e=>e.id);
 const unassigned={invoiceIds:eligibleInvoices.filter(id=>!selectedInvoices.has(id)).sort(),expenseIds:eligibleExpenses.filter(id=>!selectedExpenses.has(id)).sort()};
 if(unassigned.invoiceIds.length+unassigned.expenseIds.length>1000)return fail('SC_RECONCILE_SCOPE_LIMIT');
 // Unassigned records are candidates in the same date window, not automatically part of this simulation.
 const group=(kind:'REVENUE'|'COST')=>{
  const items=rows.filter(x=>x.kind===kind),allComplete=items.every(x=>x.complete)&&!unassigned[kind==='REVENUE'?'invoiceIds':'expenseIds'].length;
  return allComplete?sum(items.map(x=>BigInt(x.observedMinor!))).toString():null;
 };
 const actualRevenue=group('REVENUE'),actualCost=rows.filter(x=>x.kind==='RECOVERABLE').every(x=>x.complete)?group('COST'):null;
 const actualProfit=actualRevenue!==null&&actualCost!==null&&rows.filter(x=>x.kind==='RECOVERABLE').every(x=>x.complete)?(BigInt(actualRevenue)-BigInt(actualCost)).toString():null;
 // The current workspace is not a bank ledger. Only recorded selected payment flows, same-day outflow first.
 events.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.kind==='IN')-Number(b.kind==='IN')||(a.id<b.id?-1:a.id>b.id?1:0));
 let balance=0n,minimum=0n;for(const e of events){balance+=e.kind==='IN'?e.amount:-e.amount;if(balance<minimum)minimum=balance;}
 const unsupportedCash=business.cash.rows.some(e=>!['SALE','SUPPLIER','TAX_PAYMENT','BANK_FEE','INTEREST'].includes(e.kind)&&BigInt(e.amount)!==0n);
 const cashComplete=events.length>0&&q.cashCoverageReviewed===true&&rows.every(x=>x.complete)&&!unassigned.invoiceIds.length&&!unassigned.expenseIds.length&&!outputVatPresent&&!unsupportedCash&&!recordOutsidePeriod;
 const observedCash=events.length?balance.toString():null,observedPeak=events.length?(-minimum).toString():null;
 return {schema:1,kind:'SC_RECONCILIATION_PREVIEW',source:{id:sid,revision:v.revision,reviewedAt:v.reviewedAt,wire:v.wire},period:{start,end,through,asOf,observedToday:workspace.today},currency:'MAD',scale:2,rows,unassignedInWindow:unassigned,
  totals:{revenue:{forecastMinor:t.revenueMinor,actualMinor:actualRevenue,deltaMinor:diff(actualRevenue,t.revenueMinor)},cost:{forecastMinor:t.costMinor,actualMinor:actualCost,deltaMinor:diff(actualCost,t.costMinor)},profit:{forecastMinor:t.profitMinor,actualMinor:actualProfit,deltaMinor:diff(actualProfit,t.profitMinor)}},
  cash:{forecastClosingMinor:t.closingMinor,forecastPeakMinor:t.peakAdditionalCashMinor,observedSelectedClosingMinor:observedCash,observedSelectedPeakMinor:observedPeak,deltaClosingMinor:cashComplete?diff(observedCash,t.closingMinor):null,deltaPeakMinor:cashComplete?diff(observedPeak,t.peakAdditionalCashMinor):null,complete:cashComplete,outputVatPresent,unsupportedCash,recordOutsidePeriod,events:events.map(e=>({...e,amount:e.amount.toString()})),scope:'RECORDED_SELECTED_FLOWS_NOT_BANK_BALANCE'},
  costBasis:'EXPLICIT_REVIEWED_MANUAL_NOT_TAX_CERTIFIED',coverage:'DECLARED_SCOPE_NOT_AUDITED_ACCOUNTING',recordBasis:'CURRENT_RECORDS_FILTERED_THROUGH_DATE_NOT_HISTORICAL_RECONSTRUCTION',moduleRevision:modules.revision,ledgerRevision:ledger.revision,execution:'DISABLED',sync:'NOT_IMPLEMENTED',externalTransmission:'DISABLED',history:'UNCHANGED'} as const;
}
