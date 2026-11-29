import {validExpense} from './expenses.ts';
import {validDate} from './documents.ts';
import {parseCostHistory,latestCostSnapshot,lineCostCoverage} from './costHistory.ts';
import {parseProjectState} from './projects.ts';
import type {CostHistory,CostRefs} from './costHistory.ts';
import type {Expense} from './expenses.ts';
import type {ProjectState,ProjectReferences} from './projects.ts';
import type {CostCoverage} from './profitability.ts';
import {parseCostCoverage} from './profitability.ts';

export type AllocationTarget={kind:'DOCUMENT';id:string}|{kind:'PROJECT';id:string};
export type ExpenseAllocation={id:string;expenseId:string;target:AllocationTarget;amountCents:number;note:string;recordedAt:string};
export type AllocationEvent={kind:'ALLOCATE';allocation:ExpenseAllocation}|{kind:'REVERSE';id:string;allocationId:string;reason:string;recordedAt:string};
export type AllocationHistory={version:1;revision:number;events:AllocationEvent[]};
export type AllocationRefs={costRefs:CostRefs;projectRefs:ProjectReferences;projects:ProjectState;expenses:readonly Expense[]};
export type AllocationCommand={kind:'ALLOCATE';allocation:Omit<ExpenseAllocation,'recordedAt'>}|{kind:'REVERSE';id:string;allocationId:string;reason:string};
const fail=(s:string):never=>{throw Error(s)};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,ks:string[])=>Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const str=(v:unknown,max=200):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v);
const stamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const money=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
const safe=(v:bigint):number=>{if(v<0n||v>BigInt(Number.MAX_SAFE_INTEGER))return fail('Total de coûts hors limite.');return Number(v)};
const targetKey=(t:AllocationTarget)=>t.kind+':'+t.id;
export const emptyAllocations=():AllocationHistory=>({version:1,revision:0,events:[]});
function target(raw:unknown):AllocationTarget{
 if(!obj(raw)||!exact(raw,['kind','id'])||!str(raw.id)||(raw.kind!=='DOCUMENT'&&raw.kind!=='PROJECT'))return fail('Destination invalide.');
 return {kind:raw.kind,id:raw.id};
}
function allocation(raw:unknown):ExpenseAllocation{
 if(!obj(raw)||!exact(raw,['id','expenseId','target','amountCents','note','recordedAt'])||!str(raw.id)||!str(raw.expenseId)||!money(raw.amountCents)||!str(raw.note,500)||!stamp(raw.recordedAt))return fail('Affectation invalide.');
 return {id:raw.id,expenseId:raw.expenseId,target:target(raw.target),amountCents:raw.amountCents,note:raw.note,recordedAt:raw.recordedAt};
}
function indexes(refs:AllocationRefs){
 const projects=parseProjectState(refs.projects,refs.projectRefs),docs=new Map(refs.costRefs.documents.map(d=>[d.id,d])),expenses=new Map<string,Expense>();
 if(docs.size!==refs.costRefs.documents.length||refs.projectRefs.documents.length!==docs.size||refs.projectRefs.documents.some(d=>!docs.has(d.id)))return fail('Documents incohérents.');
 for(const e of refs.expenses){if(!validExpense(e)||expenses.has(e.id))return fail('Dépenses incohérentes.');expenses.set(e.id,e)}
 return {projects,docs,expenses};
}
function validateTarget(t:AllocationTarget,i:ReturnType<typeof indexes>,forWrite:boolean,day:string){
 if(t.kind==='DOCUMENT'){const d=i.docs.get(t.id);if(!d||d.type!=='FACTURE'||!['FINALIZED','PAID','CANCELLED'].includes(d.status)||!validDate(d.date)||d.date>day||(forWrite&&d.status==='CANCELLED'))return fail('Facture incompatible.')}
 else {const p=i.projects.projects.find(p=>p.id===t.id);if(!p||p.createdAt.slice(0,10)>day||(forWrite&&p.status!=='OPEN'))return fail('Dossier incompatible.')}
}
function replay(input:unknown,refs:AllocationRefs){
 if(!obj(input)||!exact(input,['version','revision','events'])||input.version!==1||!Array.isArray(input.events)||input.events.length>50000||input.revision!==input.events.length)return fail('Journal affectations invalide.');
 const i=indexes(refs),ids=new Set<string>(),active=new Map<string,ExpenseAllocation>(),used=new Map<string,bigint>(),events:AllocationEvent[]=[];let last='';
 for(const e of input.events){
  if(!obj(e))return fail('Événement invalide.');
  if(e.kind==='ALLOCATE'&&exact(e,['kind','allocation'])){
   const a=allocation(e.allocation),expense=i.expenses.get(a.expenseId);if(ids.has(a.id)||a.recordedAt<last||!expense||expense.htCents===null||expense.date>a.recordedAt.slice(0,10))return fail('Dépense ou affectation incompatible.');
   validateTarget(a.target,i,false,a.recordedAt.slice(0,10));
   const next=(used.get(a.expenseId)??0n)+BigInt(a.amountCents);if(next>BigInt(expense.htCents))return fail('Montant affecté supérieur au HT disponible.');
   ids.add(a.id);active.set(a.id,a);used.set(a.expenseId,next);events.push({kind:'ALLOCATE',allocation:a});last=a.recordedAt;
  }else if(e.kind==='REVERSE'&&exact(e,['kind','id','allocationId','reason','recordedAt'])&&str(e.id)&&str(e.allocationId)&&str(e.reason,500)&&stamp(e.recordedAt)){
   const a=active.get(e.allocationId);if(ids.has(e.id)||!a||e.recordedAt<last)return fail('Annulation invalide ou déjà effectuée.');
   ids.add(e.id);active.delete(a.id);used.set(a.expenseId,(used.get(a.expenseId)??0n)-BigInt(a.amountCents));events.push({kind:'REVERSE',id:e.id,allocationId:e.allocationId,reason:e.reason,recordedAt:e.recordedAt});last=e.recordedAt;
  }else return fail('Événement invalide.');
 }
 for(const a of active.values()){
  if(i.expenses.get(a.expenseId)?.status!=='RECORDED')return fail('Annulez les affectations avant la dépense.');
  if(a.target.kind==='DOCUMENT'&&i.docs.get(a.target.id)?.status==='CANCELLED')return fail('Annulez les affectations avant la facture.');
 }
 return {history:{version:1 as const,revision:events.length,events},active,used,index:i};
}
export function parseAllocations(input:unknown,refs:AllocationRefs):AllocationHistory{return replay(input,refs).history}
export function applyAllocationCommand(input:unknown,expected:number,cmd:AllocationCommand,refs:AllocationRefs,now:string):AllocationHistory{
 const r=replay(input===undefined?emptyAllocations():input,refs);if(r.history.revision!==expected)return fail('Affectations modifiées : actualisez.');
 if(!obj(cmd)||!stamp(now))return fail('Commande invalide.');
 let event:AllocationEvent;
 if(cmd.kind==='ALLOCATE'&&exact(cmd,['kind','allocation'])){
  if(!obj(cmd.allocation)||!exact(cmd.allocation,['id','expenseId','target','amountCents','note']))return fail('Affectation invalide.');
  const a=allocation({...cmd.allocation,recordedAt:now}),expense=r.index.expenses.get(a.expenseId);
  if(!expense||expense.status!=='RECORDED'||expense.htCents===null)return fail('Dépense HT confirmée nécessaire.');
  validateTarget(a.target,r.index,true,now.slice(0,10));event={kind:'ALLOCATE',allocation:a};
 }else if(cmd.kind==='REVERSE'&&exact(cmd,['kind','id','allocationId','reason'])&&str(cmd.id)&&str(cmd.allocationId)&&str(cmd.reason,500)){
  event={kind:'REVERSE',id:cmd.id,allocationId:cmd.allocationId,reason:cmd.reason,recordedAt:now};
 }else return fail('Commande invalide.');
 return parseAllocations({...r.history,revision:r.history.revision+1,events:[...r.history.events,event]},refs);
}
export function allocationSummary(input:unknown,refs:AllocationRefs){
 const r=replay(input,refs),byTarget=new Map<string,bigint>();
 for(const a of r.active.values())byTarget.set(targetKey(a.target),(byTarget.get(targetKey(a.target))??0n)+BigInt(a.amountCents));
 return{active:[...r.active.values()],byTarget:[...byTarget].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,value])=>({key,cents:safe(value)})),expenses:[...r.index.expenses.values()].filter(e=>e.status==='RECORDED'&&e.htCents!==null).map(e=>({expenseId:e.id,allocatedCents:safe(r.used.get(e.id)??0n),remainingCents:safe(BigInt(e.htCents!)-(r.used.get(e.id)??0n))}))};
}
/** Alternative cost bases, never add an expense allocation to a line-cost snapshot.
 * A separate explicit review of completeness is required; persistence must bind it to revisions. */
export function documentCostCoverage(costs:CostHistory,allocations:AllocationHistory,refs:AllocationRefs,documentId:string,expenseReviewComplete=false):CostCoverage{
 if(typeof expenseReviewComplete!=='boolean')return fail('Revue invalide.');
 const h=parseCostHistory(costs,refs.costRefs),r=replay(allocations,refs),s=latestCostSnapshot(h,documentId);
 const active=[...r.active.values()].filter(a=>a.target.kind==='DOCUMENT'&&a.target.id===documentId);
 if(active.length&&s?.lines.length)return fail('Choisir une seule base de coût par facture : lignes ou dépenses.');
 if(!active.length)return lineCostCoverage(s);
 const total=safe(active.reduce((sum,a)=>sum+BigInt(a.amountCents),0n));
 return parseCostCoverage({state:expenseReviewComplete?'COMPLETE':'PARTIAL',confirmedCents:total,estimatedCents:0,hasEstimates:false});
}
/** Consolidated project expense allocation OR attached invoice costs, not both. */
export function validateCombinedCosts(costs:CostHistory,allocations:AllocationHistory,refs:AllocationRefs):void{
 const h=parseCostHistory(costs,refs.costRefs),r=replay(allocations,refs),lineDocs=new Set<string>();
 for(const d of refs.costRefs.documents)if(d.type==='FACTURE'&&d.status!=='CANCELLED'&&latestCostSnapshot(h,d.id)?.lines.length)lineDocs.add(d.id);
 const documentTargets=new Set<string>(),projectTargets=new Set<string>();
 for(const a of r.active.values()){
  if(a.target.kind==='DOCUMENT'){if(lineDocs.has(a.target.id))return fail('Base de coût facture en conflit.');documentTargets.add(a.target.id)}
  else projectTargets.add(a.target.id);
 }
 for(const l of r.index.projects.links)if(projectTargets.has(l.projectId)&&(lineDocs.has(l.documentId)||documentTargets.has(l.documentId)))return fail('Base de coût dossier en conflit avec une facture rattachée.');
}
