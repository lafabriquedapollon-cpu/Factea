import type {BusinessState} from '../data/businessState.ts';
import type {CatalogItem,CommercialDocument} from './types.ts';
import {stockReport,stockDecimal} from './stockReport.ts';
import {readStockValueState} from '../data/stockValueState.ts';
import {readStockValueRegister} from './stockValueCommands.ts';
import {deliveryCoverage} from './stockDelivery.ts';
import {csvText} from './receiptReport.ts';
/** Local operational inventory report. Non-inventoried tracked articles are unknown,
 * not zero. No heterogeneous quantity total, no accounting or profit consolidation. */
export function stockValuationReport(state:BusinessState,catalog:readonly CatalogItem[],documents:readonly CommercialDocument[]){
 const quantities=stockReport(state,catalog);
 if(!state.valuation)throw Error('Valorisation non activée.');
 const stored=readStockValueState(state.stock,state.valuation),r=readStockValueRegister(state.stock,stored.register).valuation;
 const byId=new Map(r.items.map(i=>[i.articleId,i])),byMovement=new Map(r.movements.map(m=>[m.movementId,m]));
 const links=new Map(stored.register.records.filter(x=>x.kind==='DELIVERY').map(x=>[x.movementId,x.link]));
 const items=quantities.items.map(q=>{
  const v=byId.get(q.articleId);
  if(q.quantityMilli!==null&&(!v||v.quantityMilli!==q.quantityMilli||v.unit!==q.unit))throw Error('Quantité et valorisation incohérentes.');
  return {...q,valueCents:v?.valueCents??null,certainty:v?.certainty??'UNKNOWN' as const};
 });
 const movements=quantities.movements.map(m=>{const v=byMovement.get(m.id);if(!v||v.deltaMilli!==m.deltaMilli||v.quantityMilli!==m.balanceMilli)throw Error('Mouvement valorisé incohérent.');
  return {...m,inCostCents:v.inCostCents,outCostCents:v.outCostCents,movementCertainty:v.movementCertainty,valueAfterCents:v.balance.valueCents,valueAfterCertainty:v.balance.certainty,delivery:links.get(m.id)??null};
 });
 const unknownItems=items.filter(i=>i.valueCents===null).length;
 const confirmedItems=items.filter(i=>i.certainty==='CONFIRMED').length,estimatedItems=items.filter(i=>i.certainty==='ESTIMATED').length;
 return {stockRevision:quantities.stockRevision,valueRevision:stored.register.revision,tracked:items.length,uninventoried:quantities.uninventoried,unknownItems,confirmedItems,estimatedItems,confirmedCents:r.confirmedCents,estimatedCents:r.estimatedCents,knownSubtotalCents:r.knownSubtotalCents,totalValueCents:unknownItems?null:r.totalValueCents,items,movements,checkpoints:r.checkpoints,deliveries:deliveryCoverage(state.stock,stored.register,documents)};
}
export type StockValuationReport=ReturnType<typeof stockValuationReport>;
/** Exact cents as decimal string, no floating point formatting on large sums. */
export function valuationMoney(n:number){if(!Number.isSafeInteger(n)||n<0)throw Error('Valeur non sûre.');const b=BigInt(n);return (b/100n).toString()+','+(b%100n).toString().padStart(2,'0')}
const row=(cells:string[])=>cells.map(csvText).join(';'),money=(n:number|null)=>n===null?'""':'"'+valuationMoney(n)+'"',qty=(n:number|null)=>n===null?'""':'"'+stockDecimal(n)+'"';
const csv=(header:string[],rows:string[])=>'\uFEFF'+[row(header),...rows].join('\r\n')+'\r\n';
export const valuationInventoryCsv=(r:StockValuationReport)=>csv(['Identifiant article','Désignation','Unité','Quantité','Valeur HT MAD','Certitude','État','Révision stock','Révision valorisation'],r.items.map(i=>[row([i.articleId,i.designation,i.unit]),qty(i.quantityMilli),money(i.valueCents),row([i.certainty,i.status,String(r.stockRevision),String(r.valueRevision)])].join(';')));
export const valuationMovementCsv=(r:StockValuationReport)=>csv(['Mouvement','Article','Désignation historique','Unité','Date','Type','Variation','Solde quantité','Coût entrée HT MAD','Coût sortie HT MAD','Certitude mouvement','Valeur après mouvement HT MAD','Certitude valeur','Correction de','Bon de livraison','Ligne BL','Motif'],r.movements.map(m=>[row([m.id,m.articleId,m.designation,m.unit,m.date,m.kind]),qty(m.deltaMilli),qty(m.balanceMilli),money(m.inCostCents),money(m.outCostCents),row([m.movementCertainty]),money(m.valueAfterCents),row([m.valueAfterCertainty,m.reversesId,m.delivery?.documentNumber??'',m.delivery?.lineId??'',m.reason])].join(';')));
export const valuationCheckpointCsv=(r:StockValuationReport)=>csv(['Inventaire valorisé','Article','Révision stock','Quantité','Valeur avant HT MAD','Certitude avant','Valeur après HT MAD','Certitude après','Motif'],r.checkpoints.map(c=>[row([c.id,c.articleId,String(c.stockRevision)]),qty(c.quantityMilli),money(c.before.valueCents),row([c.before.certainty]),money(c.after.valueCents),row([c.after.certainty,c.reason])].join(';')));
