import type {CommercialDocument} from './types.ts';
import {previewFullCredit} from './creditPreview.ts';
import {validDate} from './documents.ts';
export type CreditAction={id:string;sourceId:string;date:string;reason:string;kind:'CREDIT';htCents:number}|{id:string;sourceId:string;date:string;reason:string;kind:'REFUND';amountCents:number};
export type CreditScenario={kind:'SIMULATION';sourceId:string;sourceNumber:string;asOf:string;originalHTCents:number;originalVATCents:number;originalTTCCents:number;recordedPaymentsCents:number;simulatedCreditHTCents:number;simulatedCreditVATCents:number;simulatedCreditTTCCents:number;simulatedRefundCents:number;netInvoiceCents:number;remainingReceivableCents:number;clientCreditToRegularizeCents:number;remainingCreditHTCents:number;remainingCreditVATCents:number;events:readonly {id:string;kind:CreditAction['kind'];date:string;htCents:number;vatCents:number;ttcCents:number;refundCents:number;remainingReceivableCents:number;clientCreditToRegularizeCents:number}[]};
const requireSafe=(x:unknown,message:string)=>{if(!x)throw Error(message)};
const positive=(n:number)=>Number.isSafeInteger(n)&&n>0;
/** Cumulative proportional rounding of original cents for a single-rate simulation only.
 * This is NOT a statutory VAT formula. For mixed rates, only a full first credit is simulated. */
function allocatedVAT(ht:number,totalHT:number,totalVAT:number):number{
 const n=BigInt(ht)*BigInt(totalVAT),d=BigInt(totalHT);
 return Number((2n*n+d)/(2n*d));
}
/** Pure non-emissive scenario, no numbers, PDF, storage, refund execution or accounting mutation.
 * All simulated events must be after recorded payments; no retrospective cash reconstruction. */
export function simulateCredits(invoice:CommercialDocument,input:{today:string;actions:readonly CreditAction[]}):CreditScenario{
 const origin=previewFullCredit(invoice,{date:input.today,today:input.today,reason:'Simulation interne',existingCreditSourceIds:[]});
 const HT=origin.htCents,VAT=origin.vatCents,TTC=origin.ttcCents,paid=origin.recordedPaymentsUnchangedCents;
 requireSafe(HT>0,'Base HT nulle : simulation partielle indisponible');
 const rates=new Set(invoice.lines.filter(l=>l.unitPriceHT>0&&l.discountPercent<100).map(l=>l.vatRate));
 let previous=invoice.payments.reduce((last,p)=>p.date>last?p.date:last,invoice.date);
 let ch=0,cv=0,refunded=0;
 const ids=new Set<string>(),events:CreditScenario['events'][number][]=[];
 const balances=()=>{const net=TTC-ch-cv,netPaid=paid-refunded;return{netInvoiceCents:net,remainingReceivableCents:Math.max(0,net-netPaid),clientCreditToRegularizeCents:Math.max(0,netPaid-net)}};
 for(const a of input.actions){
  requireSafe(a&&typeof a.id==='string'&&a.id.trim()&&!ids.has(a.id)&&a.sourceId===invoice.id,'Action dupliquée ou facture origine incorrecte');
  requireSafe(typeof a.reason==='string'&&a.reason.trim()&&a.reason.trim().length<=500,'Motif obligatoire');
  requireSafe(validDate(a.date)&&a.date>=previous&&a.date<=input.today,'Dates de simulation incohérentes');
  ids.add(a.id);previous=a.date;let h=0,v=0,r=0;
  if(a.kind==='CREDIT'){
   requireSafe(positive(a.htCents)&&a.htCents<=HT-ch,'Avoir supérieur au HT disponible ou nul');
   requireSafe(rates.size===1||(ch===0&&a.htCents===HT),'Avoir partiel à TVA mixte : ventilation non validée');
   h=a.htCents;const next=ch+h;const target=next===HT?VAT:allocatedVAT(next,HT,VAT);v=target-cv;
   requireSafe(Number.isSafeInteger(v)&&v>=0&&target<=VAT&&h+v<=TTC-ch-cv,'Plafond TTC/TVA dépassé');
   ch=next;cv=target;
  }else if(a.kind==='REFUND'){
   requireSafe(positive(a.amountCents)&&a.amountCents<=balances().clientCreditToRegularizeCents,'Remboursement simulé supérieur au crédit client disponible ou nul');
   r=a.amountCents;refunded+=r;
  }else throw Error('Action de simulation inconnue');
  const bal=balances();requireSafe([ch,cv,refunded,bal.netInvoiceCents,bal.remainingReceivableCents,bal.clientCreditToRegularizeCents].every(n=>Number.isSafeInteger(n)&&n>=0)&&refunded<=paid,'Scénario incohérent');
  events.push({id:a.id,kind:a.kind,date:a.date,htCents:h,vatCents:v,ttcCents:h+v,refundCents:r,remainingReceivableCents:bal.remainingReceivableCents,clientCreditToRegularizeCents:bal.clientCreditToRegularizeCents});
 }
 return{kind:'SIMULATION',sourceId:invoice.id,sourceNumber:invoice.number,asOf:input.today,originalHTCents:HT,originalVATCents:VAT,originalTTCCents:TTC,recordedPaymentsCents:paid,simulatedCreditHTCents:ch,simulatedCreditVATCents:cv,simulatedCreditTTCCents:ch+cv,simulatedRefundCents:refunded,...balances(),remainingCreditHTCents:HT-ch,remainingCreditVATCents:VAT-cv,events};
}
