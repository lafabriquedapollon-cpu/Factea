import {jsPDF} from 'jspdf';
import type {Client,Company} from '../domain/types.ts';
import {accountEvents} from '../domain/commercial.ts';
import type {clientAccount} from '../domain/commercial.ts';
const money=(c:number)=>new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(c/100).replace(/[\u00a0\u202f]/g,' ')+' MAD';
/** Read-only statement, separate from numbered commercial documents. */
export function renderAccountPdf(client:Client,company:Company,account:ReturnType<typeof clientAccount>,unassigned:number,now=new Date()){
 const events=accountEvents(account),finance=account.finance;if(!finance||!events)throw Error('Compte incohérent : relevé indisponible.');
 if(account.documents.some(d=>d.clientId!==client.id))throw Error('Identité client incohérente.');
 const pdf=new jsPDF({unit:'mm',format:'a4',compress:false,putOnlyUsedFonts:true});pdf.setProperties({title:'FACTEA - Relevé client',subject:'Relevé informatif non numéroté'});
 const byId=new Map(account.documents.map(d=>[d.id,d]));let y=16;const layout:{page:number;kind:string;top:number;bottom:number}[]=[];
 const font=(size:number,bold=false)=>{pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(37,40,33)};
 const header=()=>{pdf.setFillColor(247,243,235);pdf.rect(0,0,210,297,'F');font(17,true);pdf.text('RELEVÉ CLIENT',15,16);font(9);pdf.text('FACTEA · Signature',195,16,{align:'right'});pdf.setDrawColor(183,139,72);pdf.line(15,21,195,21);y=28};
 const ensure=(h:number)=>{if(y+h>272){pdf.addPage();header()}};
 const block=(text:string,kind:string,size=10,bold=false)=>{font(size,bold);const lines:string[]=pdf.splitTextToSize(text,180);for(const line of lines){ensure(6);font(size,bold);pdf.text(line,15,y+4);layout.push({page:pdf.getCurrentPageInfo().pageNumber,kind,top:y,bottom:y+6});y+=6}};
 header();block('Émetteur actuel : '+(company.name||'Non renseigné'),'issuer',11,true);block('Client : '+(client.company||client.name),'client',12,true);if(client.ice)block('ICE : '+client.ice,'ice');block('Établi le '+now.toISOString().slice(0,10)+' · Toutes périodes','date');block('Factures actives liées à cette fiche ; situation au '+account.today+'. Hors factures annulées et mouvements futurs.','scope',9);y+=3;
 block('Facturé TTC : '+money(finance.billedCents),'billed',12,true);block('Encaissé à ce jour : '+money(finance.collectedCents),'collected',12,true);block('Solde calculé : '+money(finance.remainingCents),'remaining',13,true);block(finance.outstanding+' facture(s) à régler','outstanding');
 if(account.cancelledWithPayments.length)block(account.cancelledWithPayments.length+' facture(s) annulée(s) avec règlements exclus des totaux, à vérifier séparément.','warning',9,true);
 if(account.excludedFutureInvoices||account.excludedFuturePayments)block(account.excludedFutureInvoices+' facture(s) future(s), '+account.excludedFuturePayments+' règlement(s) futur(s) exclus du relevé.','warning',9,true);
 if(unassigned)block(unassigned+' document(s) non rattaché(s) dans la base entière, non inclus ici.','warning',9);
 y+=4;block('MOUVEMENTS CHRONOLOGIQUES ('+events.length+')','ledger',11,true);
 for(const event of events){ensure(18);const d=byId.get(event.documentId);block(event.date+' · '+(event.kind==='invoice'?'Facture':'Règlement')+' · '+(d?.number??''),'event',10,true);block('Mouvement : '+(event.amountCents<0?'-':'+')+money(Math.abs(event.amountCents))+'   |   Solde : '+money(event.balanceCents),'balance',9);y+=2}
 if(!events.length)block('Aucun mouvement enregistré.','empty');
 block('Relevé informatif selon les données locales, sans numéro de facture. À vérifier avant diffusion.','disclaimer',9);
 const pageCount=pdf.getNumberOfPages();for(let i=1;i<=pageCount;i++){pdf.setPage(i);pdf.setDrawColor(183,139,72);pdf.line(15,280,195,280);font(8);pdf.text('FACTEA · Relevé informatif',15,286);pdf.text('Page '+i+' / '+pageCount,195,286,{align:'right'})}return{pdf,layout,pageCount};
}
