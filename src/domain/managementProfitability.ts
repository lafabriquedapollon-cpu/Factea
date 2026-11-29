import {profitabilityReport,profitSummary,parseCostCoverage} from './profitability.ts';
import type {ProfitRow,ProfitSummary,CostCoverage} from './profitability.ts';
import {allocationSummary,validateCombinedCosts,documentCostCoverage} from './costAllocation.ts';
import type {AllocationHistory,AllocationRefs,AllocationTarget} from './costAllocation.ts';
import type {CostHistory} from './costHistory.ts';
import {parseExpenseReviews,expenseReviewComplete} from './expenseReviews.ts';
import type {ExpenseReview} from './expenseReviews.ts';
import type {CommercialDocument} from './types.ts';
type Group={id:string;invoiceCount:number;invoiceIds:string[];summary:ProfitSummary;basis:'INVOICES'|'PROJECT_EXPENSES'};
/** Current-state, lifetime-through-today report. Project expense pools are never distributed
 * to invoices or mixed with invoice-level cost pools. Group totals count economic units. */
export function managementProfitability(docs:readonly CommercialDocument[],refs:AllocationRefs,h:CostHistory,a:AllocationHistory,reviews:readonly ExpenseReview[],today:string){
 if(docs.length!==refs.costRefs.documents.length||docs.some(d=>!refs.costRefs.documents.some(r=>r.id===d.id&&r.type===d.type&&r.status===d.status&&r.date===d.date&&JSON.stringify(r.lines)===JSON.stringify(d.lines))||!refs.projectRefs.documents.some(r=>r.id===d.id&&r.clientId===d.clientId)))throw Error('Références de rentabilité incohérentes.');
 validateCombinedCosts(h,a,refs);const checked=parseExpenseReviews(reviews,h,a,refs);
 if(h.rates.some(x=>x.recordedAt.slice(0,10)>today)||h.snapshots.some(x=>x.recordedAt.slice(0,10)>today)||a.events.some(x=>(x.kind==='ALLOCATE'?x.allocation.recordedAt:x.recordedAt).slice(0,10)>today))throw Error('Rapport historique non pris en charge.');
 const active=allocationSummary(a,refs).active;
 const complete=(target:AllocationTarget)=>expenseReviewComplete(checked,target,h,a,refs,today);
 const report=profitabilityReport(docs,docs.filter(d=>d.type==='FACTURE'||d.type==='DEVIS').map(d=>({documentId:d.id,coverage:documentCostCoverage(h,a,refs,d.id,complete({kind:'DOCUMENT',id:d.id}))})),today);
 const invoiceMap=new Map(report.invoices.map(r=>[r.documentId,r]));
 const projectPools=new Map<string,ProfitRow>(),projects:Group[]=[];
 const invoiceProject=new Map<string,string>();
 let n=0;
 for(const p of [...refs.projects.projects].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
  const rows=refs.projects.links.filter(l=>l.projectId===p.id).map(l=>invoiceMap.get(l.documentId)).filter((r):r is ProfitRow=>!!r);
  for(const r of rows)invoiceProject.set(r.documentId,p.id);
  const direct=active.filter(x=>x.target.kind==='PROJECT'&&x.target.id===p.id);
  let summary=profitSummary(rows,'INVOICED'),basis:Group['basis']='INVOICES';
  if(direct.length){
   const cost=direct.reduce((x,y)=>x+BigInt(y.amountCents),0n);
   if(cost>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Total coûts hors limite.');
   const coverage:CostCoverage=parseCostCoverage({state:complete({kind:'PROJECT',id:p.id})?'COMPLETE':'PARTIAL',confirmedCents:Number(cost),estimatedCents:0,hasEstimates:false});
   const pool:ProfitRow={documentId:'project-unit-'+n++,clientId:p.clientId,date:today,basis:'INVOICED',revenueCents:summary.revenueCents,cost:coverage};
   projectPools.set(p.id,pool);summary=profitSummary([pool],'INVOICED');basis='PROJECT_EXPENSES';
  }
  projects.push({id:p.id,invoiceCount:rows.length,invoiceIds:rows.map(r=>r.documentId),summary,basis});
 }
 // Replace all invoices within a directly costed project by one project unit.
 // Invoice view remains independent and does not invent costs for those invoices.
 const units=[...report.invoices.filter(r=>!projectPools.has(invoiceProject.get(r.documentId)??'')),...projectPools.values()].map((r,i)=>({...r,documentId:'unit-'+i}));
 const clients=[...new Set(units.map(r=>r.clientId))].sort().map(clientId=>({clientId,invoiceCount:report.invoices.filter(r=>r.clientId===clientId).length,unitCount:units.filter(r=>r.clientId===clientId).length,summary:profitSummary(units.filter(r=>r.clientId===clientId),'INVOICED')}));
 return {report,projects,clients,consolidated:{invoiceCount:report.invoices.length,unitCount:units.length,summary:profitSummary(units,'INVOICED')},invoiceProject:Object.fromEntries(invoiceProject),directProjectIds:[...projectPools.keys()]};
}
