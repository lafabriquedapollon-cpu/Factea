import type {CommercialDocument,Client} from './types.ts';
import {invoiceBalance} from './dashboard.ts';
import {validDate,currentInvoiceBalance,localDate} from './documents.ts';

export type CommercialIssueCode='DUPLICATE_ID'|'MISSING_SOURCE'|'AMBIGUOUS_SOURCE'|'CLIENT_CONFLICT'|'CYCLE'|'UNUSUAL_LINK'|'MULTIPLE_INVOICES'|'INVALID_INVOICE'|'DUPLICATE_NUMBER'|'DUPLICATE_PAYMENT'|'CANCELLED_WITH_PAYMENTS'|'UNSAFE_TOTAL';
export type CommercialIssue={code:CommercialIssueCode;documentIds:string[]};
export type CommercialLink={from:string;to:string;kind:'revision'|'conversion'|'other'};
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
const order=(a:CommercialDocument,b:CommercialDocument)=>compare(a.date,b.date)||compare(a.createdAt,b.createdAt)||compare(a.id,b.id);
const activeInvoice=(d:CommercialDocument)=>d.type==='FACTURE'&&(d.status==='FINALIZED'||d.status==='PAID');
const groupIds=(docs:readonly CommercialDocument[])=>{const map=new Map<string,CommercialDocument[]>();for(const d of docs){const a=map.get(d.id);if(a)a.push(d);else map.set(d.id,[d])}return map};
const issue=(code:CommercialIssueCode,ids:string[]):CommercialIssue=>({code,documentIds:[...new Set(ids)].sort(compare)});

/** Read-only explicit relationships. Never infer links from names, amounts or dates. */
export function commercialCycle(docs:readonly CommercialDocument[],focusId:string){
 const groups=groupIds(docs),focus=groups.get(focusId);
 const nodes=new Map<string,CommercialDocument>(),adj=new Map<string,string[]>(),links:CommercialLink[]=[],issues:CommercialIssue[]=[];
 for(const [id,rows] of groups){if(rows.length===1){nodes.set(id,rows[0]);adj.set(id,[])}else issues.push(issue('DUPLICATE_ID',[id]))}
 if(!focus||focus.length!==1)return{documents:[] as CommercialDocument[],links:[] as CommercialLink[],issues:[issue(focus?'DUPLICATE_ID':'MISSING_SOURCE',[focusId])],rootIds:[] as string[]};
 for(const d of nodes.values()){
  if(!d.sourceDocumentId)continue;
  const source=groups.get(d.sourceDocumentId);
  if(!source){issues.push(issue('MISSING_SOURCE',[d.id,d.sourceDocumentId]));continue}
  if(source.length!==1){issues.push(issue('AMBIGUOUS_SOURCE',[d.id,d.sourceDocumentId]));continue}
  const parent=source[0];
  if(parent.clientId&&d.clientId&&parent.clientId!==d.clientId){issues.push(issue('CLIENT_CONFLICT',[parent.id,d.id]));continue}
  const kind=parent.type==='DEVIS'&&d.type==='DEVIS'?'revision':parent.type!==d.type?'conversion':'other';
  if(kind==='other'||parent.status==='DRAFT')issues.push(issue('UNUSUAL_LINK',[parent.id,d.id]));
  links.push({from:parent.id,to:d.id,kind});adj.get(parent.id)!.push(d.id);adj.get(d.id)!.push(parent.id);
 }
 const seen=new Set<string>([focusId]),queue=[focusId];for(let i=0;i<queue.length;i++){for(const id of adj.get(queue[i])??[])if(!seen.has(id)){seen.add(id);queue.push(id)}}
 const component=queue.map(id=>nodes.get(id)!).sort(order),edges=links.filter(e=>seen.has(e.from)&&seen.has(e.to));
 const relevant=issues.filter(x=>x.documentIds.some(id=>seen.has(id)));
 // Kahn's algorithm detects loops (including self-links) without recursion.
 const degree=new Map(queue.map(id=>[id,0])),children=new Map<string,string[]>();
 for(const e of edges){degree.set(e.to,degree.get(e.to)!+1);const a=children.get(e.from);if(a)a.push(e.to);else children.set(e.from,[e.to])}
 const roots=queue.filter(id=>degree.get(id)===0).sort(compare),walk=[...roots];for(let i=0;i<walk.length;i++){for(const child of children.get(walk[i])??[]){const n=degree.get(child)!-1;degree.set(child,n);if(n===0)walk.push(child)}}
 if(walk.length!==queue.length)relevant.push(issue('CYCLE',queue.filter(id=>degree.get(id)!>0)));
 const invoices=component.filter(activeInvoice);if(invoices.length>1)relevant.push(issue('MULTIPLE_INVOICES',invoices.map(d=>d.id)));
 return{documents:component,links:edges,issues:relevant,rootIds:roots};
}

/** Exact client ID, lifetime totals in integer cents. No write or reconciliation by inference. */
export function clientAccount(docs:readonly CommercialDocument[],clientId:string,today=localDate()){
 if(!validDate(today))throw Error('Date de situation invalide');
 if(!clientId.trim())throw Error('Identifiant client obligatoire');
 const linked=docs.filter(d=>d.clientId===clientId).sort(order),groups=groupIds(docs),issues:CommercialIssue[]=[];
 let billed=0,collected=0,remaining=0,outstanding=0,invalid=false;
 const rows:{document:CommercialDocument;balance:ReturnType<typeof invoiceBalance>}[]=[];
 const numbers=new Map<string,string>(),payments=new Map<string,string>();
 const related=new Set(linked.map(d=>d.id));for(const d of docs){if(d.type!=='FACTURE'||d.status==='DRAFT')continue;for(const p of d.payments){const other=payments.get(p.id);if(other!==undefined&&other!==d.id&&(related.has(other)||related.has(d.id))){issues.push(issue('DUPLICATE_PAYMENT',[other,d.id]));invalid=true}payments.set(p.id,d.id)}}
 let excludedFutureInvoices=0,excludedFuturePayments=0;
 for(const d of linked){
  if((groups.get(d.id)?.length??0)>1){issues.push(issue('DUPLICATE_ID',[d.id]));invalid=true}
  if(d.type==='FACTURE'&&d.status==='CANCELLED'&&d.payments.length)issues.push(issue('CANCELLED_WITH_PAYMENTS',[d.id]));
  if(!activeInvoice(d))continue;
  const number=d.number.trim().toUpperCase(),other=numbers.get(number);
  if(!number||other!==undefined){issues.push(issue('DUPLICATE_NUMBER',other===undefined?[d.id]:[other,d.id]));invalid=true}
  numbers.set(number,d.id);
  const balance=currentInvoiceBalance(d,today);if(!balance){issues.push(issue('INVALID_INVOICE',[d.id]));invalid=true;continue}
  excludedFuturePayments+=d.payments.filter(p=>p.date>today).length;if(d.date>today){excludedFutureInvoices++;continue}rows.push({document:d,balance});
  billed+=balance.total;collected+=balance.paid;remaining+=balance.remaining;if(balance.remaining>0)outstanding++;
 }
 if(![billed,collected,remaining].every(Number.isSafeInteger)||billed-collected!==remaining){invalid=true;issues.push(issue('UNSAFE_TOTAL',rows.map(r=>r.document.id)))}
 return{today,excludedFutureInvoices,excludedFuturePayments,documents:linked,invoices:rows,issues,finance:invalid?null:{billedCents:billed,collectedCents:collected,remainingCents:remaining,outstanding},cancelledWithPayments:linked.filter(d=>d.type==='FACTURE'&&d.status==='CANCELLED'&&d.payments.length>0)};
}
export function unassignedDocuments(docs:readonly CommercialDocument[],clients:readonly Client[]){
 const ids=new Set(clients.map(c=>c.id));return docs.filter(d=>!d.clientId||!ids.has(d.clientId)).sort(order);
}
/** Warning candidates only. R12-C will enforce a transactional conversion policy. */
export function existingConversions(docs:readonly CommercialDocument[],sourceId:string,target:CommercialDocument['type']){
 return docs.filter(d=>d.sourceDocumentId===sourceId&&d.type===target&&d.status!=='CANCELLED').sort(order);
}
/** Ledger includes payment dates separately from invoice cohort dates. */
export function accountEvents(account:ReturnType<typeof clientAccount>){
 if(!account.finance)return null;
 const events:{date:string;documentId:string;kind:'invoice'|'payment';id:string;amountCents:number}[]=[];
 for(const {document:d,balance:b} of account.invoices){if(!b||!validDate(d.date))return null;events.push({date:d.date,documentId:d.id,kind:'invoice',id:d.id,amountCents:b.total});for(const p of d.payments.filter(p=>p.date<=account.today))events.push({date:p.date,documentId:d.id,kind:'payment',id:p.id,amountCents:-Math.round(p.amount*100)})}
 events.sort((a,b)=>compare(a.date,b.date)||compare(a.kind,b.kind)||compare(a.documentId,b.documentId)||compare(a.id,b.id));let running=0;return events.map(e=>({...e,balanceCents:running+=e.amountCents}));
}

/** Related active target documents, including other branches of an explicit cycle.
 * Direct conflicting links remain visible as warnings, never silently merged. */
export function conversionCandidates(docs:readonly CommercialDocument[],sourceId:string,target:CommercialDocument['type']){
 const linked=new Set(commercialCycle(docs,sourceId).documents.map(d=>d.id));
 return docs.filter(d=>d.id!==sourceId&&d.type===target&&d.status!=='CANCELLED'&&(linked.has(d.id)||d.sourceDocumentId===sourceId)).sort(order);
}
export function conversionSnapshot(candidates:readonly CommercialDocument[]){
 return candidates.map(d=>JSON.stringify([d.id,d.status,d.updatedAt])).sort(compare);
}
