import type {CommercialDocument,PaymentMethod} from './types.ts';
import {validDate} from './documents.ts';
import {treasurySummary} from './treasury.ts';
export const receiptMethods=['CASH','BANK_TRANSFER','CHECK','CARD','OTHER','UNSPECIFIED'] as const;
export const receiptMethodLabels:Record<PaymentMethod,string>={CASH:'Espèces',BANK_TRANSFER:'Virement bancaire',CHECK:'Chèque',CARD:'Carte bancaire',OTHER:'Autre',UNSPECIFIED:'Non renseigné'};
type ReceiptEntry={documentId:string;paymentId:string;date:string;number:string;client:string;method:PaymentMethod;amountCents:number};
export type ReceiptReport={ok:true;from:string;to:string;today:string;rows:ReceiptEntry[];totalCents:number;methods:{method:PaymentMethod;count:number;cents:number}[];cancelledCount:number;futurePaymentCount:number}|{ok:false;reason:string};
export function receiptReport(docs:readonly CommercialDocument[],today:string,from:string,to:string):ReceiptReport{
 if(!validDate(today)||!validDate(from)||!validDate(to)||from>to||to>today)return{ok:false,reason:'Période invalide : choisissez des dates dans l’ordre et au plus tard aujourd’hui.'};
 const s=treasurySummary(docs,today,{from,to});if(!s.finance)return{ok:false,reason:'Données financières incohérentes : rapport indisponible.'};
 const byId=new Map(docs.map(d=>[d.id,d])),groups=new Map(receiptMethods.map(method=>[method,{method,count:0,cents:0}]));const rows:ReceiptEntry[]=[];
 for(const p of s.receipts){const d=byId.get(p.documentId),g=groups.get(p.method);if(!d||!g)return{ok:false,reason:'Un mode de règlement ou une facture est incohérent : rapport indisponible.'};g.count++;g.cents+=p.amountCents;rows.push({...p,number:d.number,client:d.client})}
 const methods=[...groups.values()];const totalCents=rows.reduce((sum,r)=>sum+r.amountCents,0);
 if(!Number.isSafeInteger(totalCents)||totalCents!==s.finance.receivedPeriodCents||methods.reduce((sum,r)=>sum+r.cents,0)!==totalCents)return{ok:false,reason:'Montants incohérents : rapport indisponible.'};
 return{ok:true,from,to,today,rows,totalCents,methods,cancelledCount:s.cancelledWithPayments.length,futurePaymentCount:s.futurePayments.length};
}
// CSV is a transaction list, no total row that could be summed twice. Protect text cells from spreadsheet formulas.
export function csvText(value:string){const clean=value.replace(/[\x00-\x1f\x7f]/g,' ');const safe=/^[\s\uFEFF]*[=+@-]/u.test(clean)?"'"+clean:clean;return '"'+safe.replace(/"/g,'""')+'"'}
export function receiptCsv(report:Extract<ReceiptReport,{ok:true}>){
 const header=['Date du règlement','Facture','Client','Mode','Montant','Devise'].map(csvText).join(';');
 const rows=report.rows.map(r=>[r.date,r.number,r.client,receiptMethodLabels[r.method],(r.amountCents/100).toFixed(2).replace('.',','),'MAD'].map(csvText).join(';'));
 return '\uFEFF'+[header,...rows].join('\r\n')+'\r\n';
}
