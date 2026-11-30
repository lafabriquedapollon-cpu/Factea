import {stockQuantity} from './stock.ts';
import type {StockCommand,StockKind} from './stock.ts';
import {readStockValueRegister,proposeStockValue} from './stockValueCommands.ts';
import type {DeliveryLink,StockValueRegister,ValueExpected} from './stockValueCommands.ts';
import type {CommercialDocument,CatalogItem} from './types.ts';
export type DeliveryCommand={kind:'DELIVERY';movement:Extract<StockCommand,{kind:Exclude<StockKind,'REVERSAL'>}>;documentId:string;lineId:string};
const fail=(s:string):never=>{throw Error(s)};
const key=(l:DeliveryLink)=>JSON.stringify([l.documentId,l.lineId]);
function documentLine(documents:readonly CommercialDocument[],documentId:string,lineId:string){
 const matches=documents.filter(d=>d.id===documentId);if(matches.length!==1)return fail('Bon de livraison absent ou ambigu.');
 const doc=matches[0],lines=doc.lines.filter(l=>l.id===lineId);if(doc.type!=='BL'||!['FINALIZED','CANCELLED'].includes(doc.status)||!doc.number||lines.length!==1)return fail('Bon de livraison ou ligne non admissible.');
 const line=lines[0],lineQuantityMilli=stockQuantity(String(line.quantity));if(!lineQuantityMilli)return fail('Quantité de livraison invalide.');
 return {doc,line,lineQuantityMilli};
}
/** Replay in chronological stock order so a forged historical over-delivery cannot
 * be concealed by a later correction. A line maps to one explicit article forever.
 * A canceled BL is valid only when every linked issue has an exact reversal. */
export function deliveryCoverage(stockInput:unknown,registerInput:unknown,documents:readonly CommercialDocument[]){
 const {stock,register}=readStockValueRegister(stockInput,registerInput);
 const links=new Map(register.records.filter(r=>r.kind==='DELIVERY').map(r=>[r.movementId,r.link]));
 const corrected=new Set(register.records.filter(r=>r.kind==='REVERSAL').map(r=>r.movementId));
 const groups=new Map<string,{link:DeliveryLink;deliveredMilli:number}>();
 for(const m of stock.movements){
  const link=links.get(m.id);
  if(link){
   const {doc,line,lineQuantityMilli}=documentLine(documents,link.documentId,link.lineId);
   if(doc.number!==link.documentNumber||doc.date!==link.documentDate||line.designation!==link.designation||line.unit!==link.unit||lineQuantityMilli!==link.lineQuantityMilli)return fail('Bon de livraison lié : référence historique modifiée.');
   const k=key(link),prior=groups.get(k);if(prior&&prior.link.articleId!==link.articleId)return fail('Une ligne de livraison ne peut pas changer de produit.');
   const n=(prior?.deliveredMilli??0)+link.quantityMilli;if(!Number.isSafeInteger(n)||n>lineQuantityMilli)return fail('Quantité livrée supérieure au bon de livraison.');
   groups.set(k,{link:prior?.link??link,deliveredMilli:n});
  }else if(m.kind==='REVERSAL'&&links.has(m.reversesId)){
   if(!corrected.has(m.id))return fail('Correction de livraison sans preuve.');
   const target=links.get(m.reversesId)!,g=groups.get(key(target));if(!g||g.deliveredMilli<target.quantityMilli)return fail('Correction de livraison incompatible.');
   g.deliveredMilli-=target.quantityMilli;
  }
 }
 const result=[...groups.values()].map(g=>{const {doc}=documentLine(documents,g.link.documentId,g.link.lineId);if(doc.status==='CANCELLED'&&g.deliveredMilli>0)return fail('Bon de livraison lié : corrigez les sorties avant annulation.');return {...g,remainingMilli:g.link.lineQuantityMilli-g.deliveredMilli}});
 return result;
}
export function proposeDelivery(profile:unknown,stock:unknown,register:StockValueRegister,expected:ValueExpected,command:DeliveryCommand,catalog:readonly CatalogItem[],documents:readonly CommercialDocument[],today:string){
 if(!command||Object.keys(command).length!==4||command.kind!=='DELIVERY'||command.movement?.kind!=='OUT')return fail('Commande de livraison invalide.');
 deliveryCoverage(stock,register,documents);
 const {doc,line,lineQuantityMilli}=documentLine(documents,command.documentId,command.lineId);if(doc.status!=='FINALIZED'||command.movement.date<doc.date)return fail('Bon de livraison non finalisé ou date incompatible.');
 const next=proposeStockValue(profile,stock,register,expected,{kind:'MOVE',movement:command.movement,cost:null},catalog,today),m=next.stock.movements.at(-1)!;
 if(m.unit!==line.unit)return fail('Unité du produit incompatible avec le bon de livraison.');
 const link:DeliveryLink={documentId:doc.id,lineId:line.id,documentNumber:doc.number,documentDate:doc.date,designation:line.designation,articleId:m.articleId,unit:m.unit,lineQuantityMilli,quantityMilli:m.quantityMilli};
 const r=readStockValueRegister(next.stock,{version:1,revision:next.register.revision+1,records:[...next.register.records,{kind:'DELIVERY',id:m.id,stockRevision:next.stock.revision,recordedOn:today,movementId:m.id,link}]});
 deliveryCoverage(r.stock,r.register,documents);return r;
}
