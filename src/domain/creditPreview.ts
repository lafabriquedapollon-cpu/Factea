import type {CommercialDocument} from './types.ts';
import {calculate} from './finance.ts';
import {validDate} from './documents.ts';
import {invoiceBalance} from './dashboard.ts';
export type CreditPreview={kind:'SIMULATION';sourceId:string;sourceNumber:string;sourceDate:string;date:string;reason:string;htCents:number;vatCents:number;ttcCents:number;receivableReductionCents:number;clientCreditToRegularizeCents:number;recordedPaymentsUnchangedCents:number;refundRecordedCents:0};
const fail=(message:string):never=>{throw Error(message)};
const cents=(n:number)=>{const c=Math.round(n*100);if(!Number.isFinite(n)||!Number.isSafeInteger(c)||c<0)fail('Montant non sûr');return c};
/** Conservative first full-credit preview only. Never issues a document, writes, allocates a number or changes a balance. */
export function previewFullCredit(invoice:CommercialDocument,input:{date:string;today:string;reason:string;existingCreditSourceIds:readonly string[]}):CreditPreview{
 if(!validDate(input.today)||!validDate(input.date)||input.date>input.today||!validDate(invoice.date)||input.date<invoice.date)fail('Date invalide');
 if(typeof input.reason!=='string'||!input.reason.trim()||input.reason.trim().length>500)fail('Motif obligatoire, 500 caractères maximum');
 if(!invoice.id.trim()||!invoice.number.trim()||!invoice.client.trim())fail('Facture origine incomplète');
 if(input.existingCreditSourceIds.includes(invoice.id))fail('Avoir existant : simulation intégrale indisponible');
 const b=invoiceBalance(invoice);if(!b)return fail('Facture non éligible');
 if(invoice.payments.some(p=>p.date>input.date))fail('Règlement futur par rapport à la date de simulation');
 const f=calculate(invoice),htCents=cents(f.totalHT),vatCents=cents(f.totalVAT),ttcCents=cents(f.totalTTC);
 if(!ttcCents||ttcCents!==b.total||!Number.isSafeInteger(htCents+vatCents)||htCents+vatCents!==ttcCents)fail('Totaux origine incohérents');
 return{kind:'SIMULATION',sourceId:invoice.id,sourceNumber:invoice.number,sourceDate:invoice.date,date:input.date,reason:input.reason.trim(),htCents,vatCents,ttcCents,receivableReductionCents:b.remaining,clientCreditToRegularizeCents:b.paid,recordedPaymentsUnchangedCents:b.paid,refundRecordedCents:0};
}
