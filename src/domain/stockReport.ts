import type {CatalogItem} from './types.ts';
import type {BusinessState} from '../data/businessState.ts';
import {validateBusinessStock,parseBusinessProfile,eligibleStockItems} from './businessProfile.ts';
import {parseStock,stockBalances} from './stock.ts';
import {csvText} from './receiptReport.ts';
export function stockReport(state:BusinessState,catalog:readonly CatalogItem[]){
 const profile=parseBusinessProfile(state.profile),stock=parseStock(state.stock);validateBusinessStock(profile,stock,catalog);
 if(!profile.stockEnabled)throw Error('Gestion de stock désactivée.');
 const balances=new Map(stockBalances(stock).map(b=>[b.articleId,b]));
 const items=eligibleStockItems(profile,catalog).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(i=>{const b=balances.get(i.id);return{articleId:i.id,designation:i.designation,unit:i.unit,quantityMilli:b?.quantityMilli??null,lastDate:b?.lastDate??'',status:!b?'NON_INVENTORIE':b.quantityMilli===0?'EPUISE':'DISPONIBLE'}});
 const totals=new Map<string,number>(),deltas=new Map<string,number>();
 const movements=stock.movements.map(m=>{const delta=m.kind==='REVERSAL'?-deltas.get(m.reversesId)!:['OUT','ADJUST_OUT'].includes(m.kind)?-m.quantityMilli:m.quantityMilli;deltas.set(m.id,delta);const balance=(totals.get(m.articleId)??0)+delta;totals.set(m.articleId,balance);return{...m,deltaMilli:delta,balanceMilli:balance}});
 return{profileRevision:profile.revision,stockRevision:stock.revision,items,movements,tracked:items.length,uninventoried:items.filter(i=>i.quantityMilli===null).length,empty:items.filter(i=>i.quantityMilli===0).length}
}
export type StockReport=ReturnType<typeof stockReport>;
export function stockDecimal(n:number){if(!Number.isSafeInteger(n))throw Error('Quantité non sûre');const v=BigInt(n),a=v<0n?-v:v;return(v<0n?'-':'')+(a/1000n).toString()+','+(a%1000n).toString().padStart(3,'0')}
const row=(cells:string[])=>cells.map(csvText).join(';'),num=(n:number|null)=>n===null?'""':'"'+stockDecimal(n)+'"';
export function stockInventoryCsv(r:StockReport){return '\uFEFF'+[row(['Identifiant article','Désignation','Unité','Quantité enregistrée','Statut','Dernier mouvement','Révision stock']),...r.items.map(i=>[row([i.articleId,i.designation,i.unit]),num(i.quantityMilli),row([i.status,i.lastDate,String(r.stockRevision)])].join(';'))].join('\r\n')+'\r\n'}
export function stockJournalCsv(r:StockReport){return '\uFEFF'+[row(['Identifiant mouvement','Identifiant article','Désignation historique','Unité','Date','Type','Variation','Solde après mouvement','Motif','Correction de']),...r.movements.map(m=>[row([m.id,m.articleId,m.designation,m.unit,m.date,m.kind]),num(m.deltaMilli),num(m.balanceMilli),row([m.reason,m.reversesId])].join(';'))].join('\r\n')+'\r\n'}
