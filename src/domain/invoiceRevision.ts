import type {CommercialDocument,Line} from './types.ts';
import {localDate,validDate,validateDocument,recordedInvoiceBalance} from './documents.ts';
import {safeCalculatedTotals,safeMoneyCents} from './finance.ts';
import {updateMarks} from './richText.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';

// Product-domain foundation only: a proposal is deliberately not a CommercialDocument.
const fields=['date','client','clientId','clientAddress','clientIce','clientIfNumber','object','lines','globalDiscountPercent','dueDate'] as const;
export type RevisionField=typeof fields[number];
export type RevisionFields=Pick<CommercialDocument,RevisionField>;
export type DistributionState='NOT_SENT_OR_ACCOUNTED'|'SENT_OR_ACCOUNTED'|'UNKNOWN';
export type RevisionRequest={fields:RevisionFields;reason:string;reference:string;distribution:DistributionState;confirmed:boolean};
const exact=(v:unknown,k:readonly string[]):boolean=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...k].sort().join(',');
const bounded=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max;
const same=(a:unknown,b:unknown)=>recordSnapshot(a)===recordSnapshot(b);
export const invoiceRevisionFields=(source:CommercialDocument):RevisionFields=>structuredClone(Object.fromEntries(fields.map(k=>[k,source[k]]))) as RevisionFields;
function validLine(l:Line){
 if(!l||typeof l!=='object'||Array.isArray(l)||Object.keys(l).some(k=>!['id','designation','unit','quantity','unitPriceHT','vatRate','discountPercent','designationMarks'].includes(k))||!bounded(l.id,160)||!l.id.trim()||!bounded(l.designation,20000)||!l.designation.trim()||!bounded(l.unit,160)||![l.quantity,l.unitPriceHT,l.vatRate,l.discountPercent].every(Number.isFinite))throw Error('Article de révision invalide');
 if(l.designationMarks!==undefined&&!Array.isArray(l.designationMarks))throw Error('Mise en forme invalide');
}
export function reviewInvoiceRevision(source:CommercialDocument,expectedSource:string,request:RevisionRequest,now:Date,reviewDay=localDate(now)){
 if(recordSnapshot(source)!==expectedSource)throw Error('Facture modifiée depuis la revue');
 if(source.type!=='FACTURE'||!['FINALIZED','PAID'].includes(source.status)||!source.number.trim()||!recordedInvoiceBalance(source))throw Error('Facture finalisée et cohérente requise');
 if(!Number.isFinite(now.getTime())||!exact(request,['fields','reason','reference','distribution','confirmed'])||request.confirmed!==true||!bounded(request.reason,500)||!request.reason.trim()||!bounded(request.reference,160)||!request.reference.trim()||!['UNKNOWN','NOT_SENT_OR_ACCOUNTED','SENT_OR_ACCOUNTED'].includes(request.distribution))throw Error('Motif, preuve et confirmation requis');
 const f=structuredClone(request.fields),today=reviewDay;
 // Persist the local civil day for deterministic replay after a timezone change.
 if(!validDate(today)||Math.abs(Date.parse(today+'T12:00:00Z')-now.getTime())>36*3600000)throw Error('Jour de revue incohérent');
 if(!exact(f,fields)||!bounded(f.date,10)||!validDate(f.date)||f.date>today||!bounded(f.client,500)||!bounded(f.clientId,160)||!bounded(f.clientAddress,2000)||!bounded(f.clientIce,160)||!bounded(f.clientIfNumber,160)||!bounded(f.object,20000)||!bounded(f.dueDate,10)||!Array.isArray(f.lines)||f.lines.length>500||!Number.isFinite(f.globalDiscountPercent))throw Error('Champs de révision invalides');
 const oldLines=new Map(source.lines.map(l=>[l.id,l]));
 for(const l of f.lines)validLine(l);
 if(new Set(f.lines.map(l=>l.id)).size!==f.lines.length)throw Error('Articles dupliqués');
 // Formatting follows reviewed source; arbitrary new mark payloads are not admitted by this first contract.
 f.lines=f.lines.map(l=>{const old=oldLines.get(l.id),{designationMarks:_,...plain}=l;const marks=old?updateMarks(old.designation,l.designation,old.designationMarks??[]):[];return {...plain,...(marks.length?{designationMarks:marks}:{})}});
 const candidate:CommercialDocument={...structuredClone(source),...f,objectMarks:updateMarks(source.object,f.object,source.objectMarks??[])};
 const errors=validateDocument(candidate);if(errors.length)throw Error(errors[0]);
 const before=safeCalculatedTotals(source),after=safeCalculatedTotals(candidate);
 const changes=fields.filter(k=>!same(invoiceRevisionFields(source)[k],f[k]));
 if(!changes.length)throw Error('Aucune correction');
 const impacts:string[]=[];
 if(source.date.slice(0,4)!==f.date.slice(0,4))impacts.push('YEAR_NUMBERING');
 if(source.date.slice(0,7)!==f.date.slice(0,7))impacts.push('TAX_PERIOD');
 if(changes.some(k=>['lines','globalDiscountPercent'].includes(k)))impacts.push('FINANCIAL_REVIEW');
 if(changes.some(k=>['client','clientId','clientAddress','clientIce','clientIfNumber'].includes(k)))impacts.push('RECIPIENT_REVIEW');
 if(source.payments.length||source.status==='PAID')impacts.push('PAYMENT_REVIEW');
 if(source.payments.some(p=>p.date<f.date))impacts.push('PAYMENT_DATE_CONFLICT');
 if(request.distribution!=='NOT_SENT_OR_ACCOUNTED')impacts.push('ISSUED_OR_UNKNOWN_REVIEW');
 return {kind:'INVOICE_REVISION_PROPOSAL' as const,sourceId:source.id,sourceNumber:source.number,sourceReviewed:expectedSource,reviewedAt:now.toISOString(),reviewDay:today,fields:structuredClone(f),changes,impacts,reason:request.reason.trim(),reference:request.reference.trim(),distribution:request.distribution,before,after,deltaCents:{ht:safeMoneyCents(after.totalHT)-safeMoneyCents(before.totalHT),vat:safeMoneyCents(after.totalVAT)-safeMoneyCents(before.totalVAT),ttc:safeMoneyCents(after.totalTTC)-safeMoneyCents(before.totalTTC)},canIssue:false as const,canActivate:false as const};
}
export type InvoiceRevisionProposal=ReturnType<typeof reviewInvoiceRevision>;
