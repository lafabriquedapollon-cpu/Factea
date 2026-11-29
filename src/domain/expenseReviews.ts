import {allocationSummary} from './costAllocation.ts';
import type {AllocationHistory,AllocationRefs,AllocationTarget} from './costAllocation.ts';
import type {CostHistory} from './costHistory.ts';
export type ExpenseReview={id:string;target:AllocationTarget;reason:string;recordedAt:string;historyRevision:number;allocationRevision:number;projectRevision:number;scope:string};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const str=(x:unknown,max=200):x is string=>typeof x==='string'&&x.length>0&&x.length<=max&&x.trim()===x&&!/[\u0000-\u001f\u007f]/.test(x);
const rev=(x:unknown,max:number):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=max;
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const fail=():never=>{throw Error('Revue des coûts invalide.')};
const key=(t:AllocationTarget)=>t.kind+':'+t.id;
export function reviewScope(target:AllocationTarget,refs:AllocationRefs):string{
 const docs=target.kind==='DOCUMENT'?refs.costRefs.documents.filter(d=>d.id===target.id):refs.costRefs.documents.filter(d=>refs.projects.links.some(l=>l.projectId===target.id&&l.documentId===d.id));
 return JSON.stringify(docs.map(d=>[d.id,d.type,d.status,d.date]).sort((a,b)=>String(a[0])<String(b[0])?-1:String(a[0])>String(b[0])?1:0));
}
export function parseExpenseReviews(input:unknown,h:CostHistory,a:AllocationHistory,refs:AllocationRefs):ExpenseReview[]{
 if(!Array.isArray(input)||input.length>50000)return fail();
 const ids=new Set<string>();let last='';
 return input.map(x=>{
  if(!obj(x)||!exact(x,['id','target','reason','recordedAt','historyRevision','allocationRevision','projectRevision','scope'])||!str(x.id)||ids.has(x.id)||!obj(x.target)||!exact(x.target,['kind','id'])||!str(x.target.id)||(x.target.kind!=='DOCUMENT'&&x.target.kind!=='PROJECT')||!str(x.reason,500)||!stamp(x.recordedAt)||x.recordedAt<last||!rev(x.historyRevision,h.revision)||!rev(x.allocationRevision,a.revision)||!rev(x.projectRevision,refs.projects.revision)||typeof x.scope!=='string'||x.scope.length>200000)return fail();
  const target:AllocationTarget={kind:x.target.kind,id:x.target.id};
  if(target.kind==='DOCUMENT'?!refs.costRefs.documents.some(d=>d.id===target.id&&d.type==='FACTURE'):!refs.projects.projects.some(p=>p.id===target.id))return fail();
  ids.add(x.id);last=x.recordedAt;
  return {id:x.id,target,reason:x.reason,recordedAt:x.recordedAt,historyRevision:x.historyRevision,allocationRevision:x.allocationRevision,projectRevision:x.projectRevision,scope:x.scope};
 });
}
export function expenseReviewComplete(reviews:readonly ExpenseReview[],target:AllocationTarget,h:CostHistory,a:AllocationHistory,refs:AllocationRefs,today:string):boolean{
 const x=[...reviews].reverse().find(r=>key(r.target)===key(target));
 return !!x&&x.recordedAt.slice(0,10)<=today&&x.historyRevision===h.revision&&x.allocationRevision===a.revision&&x.projectRevision===refs.projects.revision&&x.scope===reviewScope(target,refs);
}
export function addExpenseReview(reviews:readonly ExpenseReview[],input:{id:string;target:AllocationTarget;reason:string},h:CostHistory,a:AllocationHistory,refs:AllocationRefs,now:string):ExpenseReview[]{
 if(!obj(input)||!exact(input,['id','target','reason'])||!obj(input.target)||!exact(input.target,['kind','id'])||(input.target.kind!=='DOCUMENT'&&input.target.kind!=='PROJECT')||!str(input.target.id)||!stamp(now))return fail();
 const target=input.target;
 if(!allocationSummary(a,refs).active.some(x=>key(x.target)===key(target)))throw Error('Aucune affectation active à vérifier.');
 if(target.kind==='PROJECT'&&!refs.projects.projects.some(p=>p.id===target.id&&p.status==='OPEN'))throw Error('Dossier archivé.');
 return parseExpenseReviews([...reviews,{...input,recordedAt:now,historyRevision:h.revision,allocationRevision:a.revision,projectRevision:refs.projects.revision,scope:reviewScope(target,refs)}],h,a,refs);
}
