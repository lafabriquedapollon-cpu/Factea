// Local lab contract. Reparse original transcript and current catalog on every
// transition. Snapshots bind a trusted in-memory review, not authentication or persistence.
// No source totals exist in this grammar: computed totals are NOT reconciled source totals.
import {proposeMessage} from './natural-message.mjs';
const reject=reason=>({status:'REVIEW_REQUIRED',accepted:false,reason});
const text=s=>typeof s==='string'&&s.trim().length>0&&s.length<=500&&!/[\u0000-\u001f\u007f]/.test(s);
export function inspectMessage(original,catalog){
 if(!Array.isArray(catalog)||catalog.some(x=>!x||!text(x.id)||!text(x.designation)||!text(x.unit))||new Set(catalog.map(x=>x.id)).size!==catalog.length)return reject('invalid catalog');
 const p=proposeMessage(original,catalog);
 if(!['PROPOSAL','CLARIFY_BASIS'].includes(p.status))return reject(p.reason??'unsupported transcript');
 const lines=p.lines.map((l,i)=>({...l,key:JSON.stringify([i,l.id,l.designation,l.unit,l.quantity,l.quotedAmount,l.sourceClause])}));
 return{status:'CONFIRMATION_REQUIRED',accepted:false,lines,snapshot:JSON.stringify({original,currency:p.currency,lines}),currency:'MAD'};
}
export function prepareMessageReview(original,catalog,input,L){
 const p=inspectMessage(original,catalog);if(p.status!=='CONFIRMATION_REQUIRED')return p;
 if(!input||input.snapshot!==p.snapshot||input.transcriptReviewed!==true||input.currencyConfirmed!==true||input.noAdditionalDiscountConfirmed!==true||!text(input.client)||!text(input.object)||!L.validDate(input.date)||!Array.isArray(input.rows)||input.rows.length!==p.lines.length)return p;
 const lines=[],provenance=[];
 for(const [i,l] of p.lines.entries()){
  const r=input.rows[i];
  if(!r||r.key!==l.key||r.confirmed!==true||r.unitHTConfirmed!==true||r.vatConfirmed!==true||typeof r.vatRate!=='number'||!Number.isFinite(r.vatRate)||r.vatRate<0||r.vatRate>100)return p;
  // This bounded path admits only the literal amount as the confirmed unit HT.
  // Total/TTC conversions and arbitrary changes require a separate manual workflow.
  if(r.unitPriceHT!==l.quotedAmount)return reject('changed amount or unsupported basis');
  lines.push({designation:l.designation,unit:l.unit,quantity:l.quantity,unitPriceHT:l.quotedAmount,vatRate:r.vatRate,discountPercent:0});
  provenance.push({key:l.key,catalogId:l.id,sourceClause:l.sourceClause,quantityOrigin:'TRANSCRIPT_REVIEWED',unitPriceOrigin:l.priceBasis==='EXPLICIT_UNIT_HT'?'TRANSCRIPT_EXPLICIT_REVIEWED':'USER_CONFIRMED_UNIT_HT',vatOrigin:'USER_SUPPLIED',sourceTotals:null});
 }
 try{
  const metadata={client:input.client.trim(),object:input.object.trim(),date:input.date,currency:'MAD'};
  const totals=L.safeCalculatedTotals({lines,globalDiscountPercent:0});
  const snapshot=JSON.stringify({proposalSnapshot:p.snapshot,metadata,lines,totals,provenance});
  return{status:'TOTALS_CONFIRMATION_REQUIRED',accepted:false,metadata,lines,totals,provenance,snapshot,totalsOrigin:'CALCULATED_NOT_SOURCE'};
 }catch(e){return reject('unsafe totals '+String(e))}
}
export function createMessageDraft(original,catalog,input,approval,L){
 const p=prepareMessageReview(original,catalog,input,L);
 if(p.status!=='TOTALS_CONFIRMATION_REQUIRED')return p;
 if(!approval||approval.snapshot!==p.snapshot||approval.calculatedTotalsReviewed!==true||approval.createDraftConfirmed!==true)return p;
 try{
  const draft={...L.newDocument('DEVIS',0),client:p.metadata.client,object:p.metadata.object,date:p.metadata.date,lines:p.lines.map(l=>({...l,id:crypto.randomUUID()})),globalDiscountPercent:0};
  if(L.validateDocument(draft).length||draft.type!=='DEVIS'||draft.status!=='DRAFT'||draft.number!==''||draft.payments.length!==0)return reject('draft invalid');
  return{status:'READY',accepted:true,actual:draft,totals:p.totals,provenance:{original,lines:p.provenance,totalsOrigin:p.totalsOrigin,snapshot:p.snapshot}};
 }catch(e){return reject(String(e))}
}
