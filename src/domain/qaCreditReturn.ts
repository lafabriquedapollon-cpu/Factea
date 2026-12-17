import {calculate} from './finance.ts';
import {simulateCredits} from './creditScenario.ts';
import {stockQuantity} from './stock.ts';
import {proposeStockValue,readStockValueRegister} from './stockValueCommands.ts';
import {issueCostCents} from './stockValuation.ts';
import {deliveryCoverage} from './stockDelivery.ts';
import type {StockLedger} from './stock.ts';
import type {StockValueRegister} from './stockValueCommands.ts';
import type {BusinessProfile} from './businessProfile.ts';
import type {CommercialDocument,CatalogItem} from './types.ts';

export const QA_CREDITS_KEY='pes-qa-credit-returns-v1';
export type QaCreditReturn={kind:'QA_NON_FISCAL_CREDIT';id:string;invoiceId:string;invoiceNumber:string;issueId:string;returnId:string;date:string;quantityMilli:number;htCents:number;vatCents:number;ttcCents:number;receivableCents:number;clientCreditCents:number;paidCents:number;returnedCostCents:number;refundCents:0};
const fail=(message:string):never=>{throw Error(message)};

/** Narrow QA profile: one invoice line, one proven full delivery, one return/credit per invoice.
 * Derive financial values from invoice quantity and return valuation from original stock OUT. */
export function proposeQaCreditReturn(w:{invoice:CommercialDocument;documents:readonly CommercialDocument[];catalog:readonly CatalogItem[];profile:BusinessProfile;stock:StockLedger;register:StockValueRegister;existing:readonly QaCreditReturn[]},quantity:string,today:string){
 const {invoice,documents,profile,stock,register,catalog,existing}=w;
 if(!invoice.id.startsWith('pes-r69-')||invoice.type!=='FACTURE'||!['FINALIZED','PAID'].includes(invoice.status))return fail('Facture fictive de recette requise.');
 const id='qa-credit:'+invoice.id, returnId=id+':stock';
 if(existing.some(x=>x.id===id||x.invoiceId===invoice.id)||stock.movements.some(x=>x.id===returnId))return fail('Avoir QA déjà enregistré ; aucun doublon.');
 const bl=documents.find(d=>d.id===invoice.sourceDocumentId);
 if(!bl||documents.filter(d=>d.sourceDocumentId===bl.id&&d.type==='FACTURE'&&d.status!=='CANCELLED').length!==1||bl.type!=='BL'||bl.status!=='FINALIZED'||bl.client!==invoice.client||bl.clientId!==invoice.clientId||bl.lines.length!==1||invoice.lines.length!==1)return fail('Facture ou livraison fictive ambiguë.');
 const [line]=invoice.lines,[delivery]=bl.lines;
 if(line.designation!==delivery.designation||line.unit!==delivery.unit||line.quantity!==delivery.quantity)return fail('Ligne facturée différente du bon de livraison.');
 const originalQty=stockQuantity(String(line.quantity)),qty=stockQuantity(quantity);
 if(qty>originalQty||qty===0)return fail('Quantité de retour supérieure à la livraison ou nulle.');
 const valid=deliveryCoverage(stock,register,documents).find(r=>r.link.documentId===bl.id&&r.link.lineId===delivery.id);
 const links=register.records.filter(x=>x.kind==='DELIVERY'&&x.link.documentId===bl.id&&x.link.lineId===delivery.id);
 const issue=links[0];
 if(!valid||valid.deliveredMilli!==originalQty||links.length!==1||!issue||issue.kind!=='DELIVERY')return fail('Sortie valorisée liée au BL requise.');
 if(existing.some(x=>x.issueId===issue.movementId))return fail('Cette sortie a déjà été associée à un avoir QA.');
 const source=readStockValueRegister(stock,register).valuation.movements.find(m=>m.movementId===issue.movementId);
 const returnedAt=stock.movements.find(m=>m.id===issue.movementId)?.date;
 if(!source||source.outCostCents===null||source.movementCertainty!=='CONFIRMED'||!returnedAt||today<returnedAt)return fail('Coût historique confirmé et date cohérente requis.');
 const origin=calculate(invoice);
 const htCents=issueCostCents(Math.round(origin.totalHT*100),originalQty,qty);
 const reason='Retour fictif QA '+invoice.number;
 const amounts=simulateCredits(invoice,{today,actions:[{kind:'CREDIT',id,sourceId:invoice.id,date:today,reason,htCents}]});
 const returnedCostCents=issueCostCents(source.outCostCents,originalQty,qty);
 const next=proposeStockValue(profile,stock,register,{profileRevision:profile.revision,stockRevision:stock.revision,valueRevision:register.revision},{
  kind:'MOVE',movement:{id:returnId,articleId:issue.link.articleId,date:today,kind:'IN',quantityMilli:qty,reason},
  cost:{kind:'KNOWN',reason,goods:{id:returnId+':historical',reference:issue.movementId,certainty:'CONFIRMED',amountCents:returnedCostCents},direct:[]},
 },catalog,today);
 const credit:QaCreditReturn={kind:'QA_NON_FISCAL_CREDIT',id,invoiceId:invoice.id,invoiceNumber:invoice.number,issueId:issue.movementId,returnId,date:today,quantityMilli:qty,htCents,vatCents:amounts.simulatedCreditVATCents,ttcCents:amounts.simulatedCreditTTCCents,receivableCents:amounts.remainingReceivableCents,clientCreditCents:amounts.clientCreditToRegularizeCents,paidCents:amounts.recordedPaymentsCents,returnedCostCents,refundCents:0};
 return {...next,credit};
}
