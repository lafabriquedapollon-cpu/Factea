import type {CatalogItem} from './types.ts';
import {validDate} from './documents.ts';
export const STOCK_SCALE=1000;
export const STOCK_MAX_MOVEMENTS=50000;
export const STOCK_MAX_QUANTITY=1_000_000_000_000; // integer thousandths, 1 billion units
export type StockKind='OPENING'|'IN'|'OUT'|'ADJUST_IN'|'ADJUST_OUT'|'REVERSAL';
export type StockMovement={id:string;articleId:string;designation:string;unit:string;date:string;kind:StockKind;quantityMilli:number;reason:string;reversesId:string};
export type StockLedger={version:1;revision:number;movements:StockMovement[]};
export type StockBalance={articleId:string;designation:string;unit:string;quantityMilli:number;lastDate:string;movements:number};
export type StockCommand={kind:Exclude<StockKind,'REVERSAL'>;id:string;articleId:string;date:string;quantityMilli:number;reason:string}|{kind:'REVERSAL';id:string;articleId:string;date:string;reversesId:string;reason:string};
const fail=(s:string):never=>{throw Error(s)};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const bounded=(s:unknown,n:number):s is string=>typeof s==='string'&&s.length<=n&&s.trim().length>0;
const id=(v:unknown):v is string=>bounded(v,200)&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v);
const qty=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=STOCK_MAX_QUANTITY;
const kinds:StockKind[]=['OPENING','IN','OUT','ADJUST_IN','ADJUST_OUT','REVERSAL'];
const positive=(k:StockKind)=>k==='OPENING'||k==='IN'||k==='ADJUST_IN';
export const emptyStock=():StockLedger=>({version:1,revision:0,movements:[]});
/** Decimal input -> exact integer thousandths. No floating point arithmetic on stock. */
export function stockQuantity(text:string):number{
 if(typeof text!=='string'||text.length>32||!/^\d+(?:[,.]\d{1,3})?$/.test(text.trim()))return fail('Quantité invalide : trois décimales maximum.');
 const [whole,frac='']=text.trim().replace(',','.').split('.');
 const n=BigInt(whole)*1000n+BigInt(frac.padEnd(3,'0'));
 if(n>BigInt(STOCK_MAX_QUANTITY))return fail('Quantité hors limite.');
 return Number(n)
}
function replay(input:unknown):{ledger:StockLedger;balances:Map<string,StockBalance>;entries:Map<string,{movement:StockMovement;delta:number}>;reversed:Set<string>}{
 if(!obj(input)||input.version!==1||!Array.isArray(input.movements)||input.movements.length>STOCK_MAX_MOVEMENTS||input.revision!==input.movements.length)return fail('Journal de stock invalide.');
 const balances=new Map<string,StockBalance>(),entries=new Map<string,{movement:StockMovement;delta:number}>(),reversed=new Set<string>(),movements:StockMovement[]=[];
 for(const raw of input.movements){
  if(!obj(raw)||!id(raw.id)||!id(raw.articleId)||!bounded(raw.designation,1000)||!bounded(raw.unit,100)||typeof raw.date!=='string'||!validDate(raw.date)||!kinds.includes(raw.kind as StockKind)||!qty(raw.quantityMilli)||!bounded(raw.reason,500)||typeof raw.reversesId!=='string')return fail('Mouvement invalide.');
  const m:StockMovement={id:raw.id,articleId:raw.articleId,designation:raw.designation,unit:raw.unit,date:raw.date,kind:raw.kind as StockKind,quantityMilli:raw.quantityMilli,reason:raw.reason,reversesId:raw.reversesId};
  if(entries.has(m.id)||(!m.quantityMilli&&m.kind!=='OPENING'))return fail('Mouvement dupliqué ou quantité nulle.');
  const b=balances.get(m.articleId);if(m.kind==='OPENING'?!!b:!b)return fail('Inventaire initial unique obligatoire.');
  if(b&&(m.unit!==b.unit||m.designation!==b.designation||m.date<b.lastDate))return fail('Identité, unité ou chronologie de stock incompatible.');
  let delta=positive(m.kind)?m.quantityMilli:-m.quantityMilli;
  if(m.kind==='REVERSAL'){const target=entries.get(m.reversesId);if(!target||target.movement.articleId!==m.articleId||['OPENING','REVERSAL'].includes(target.movement.kind)||reversed.has(m.reversesId)||m.quantityMilli!==target.movement.quantityMilli)return fail('Contre-mouvement invalide.');delta=-target.delta;reversed.add(m.reversesId)}
  else if(m.reversesId!=='')return fail('Référence de correction inattendue.');
  const next=(b?.quantityMilli??0)+delta;if(!qty(next))return fail('Stock négatif ou hors limite.');
  balances.set(m.articleId,{articleId:m.articleId,designation:m.designation,unit:m.unit,quantityMilli:next,lastDate:m.date,movements:(b?.movements??0)+1});entries.set(m.id,{movement:m,delta});movements.push(m);
 }
 return{ledger:{version:1,revision:movements.length,movements},balances,entries,reversed}
}
export function parseStock(input:unknown):StockLedger{return replay(input).ledger}
export function stockBalances(input:unknown):StockBalance[]{return [...replay(input).balances.values()].sort((a,b)=>a.articleId<b.articleId?-1:a.articleId>b.articleId?1:0)}
/** Pure proposal. No automatic document effect. The persistence layer must check CAS inside its write transaction. */
export function applyStockCommand(input:unknown,expectedRevision:number,command:StockCommand,catalog:readonly CatalogItem[],today:string):StockLedger{
 const state=replay(input);if(expectedRevision!==state.ledger.revision)return fail('Journal de stock modifié : actualisez.');
 if(!command||!validDate(today)||typeof command.date!=='string'||!validDate(command.date)||command.date>today||!kinds.includes(command.kind)||!id(command.id)||!id(command.articleId)||!bounded(command.reason,500))return fail('Commande stock invalide.');
 const items=catalog.filter(a=>a.id===command.articleId);if(items.length!==1||!bounded(items[0].designation,1000)||!bounded(items[0].unit,100))return fail('Article absent ou ambigu.');
 const item=items[0],balance=state.balances.get(command.articleId);if(balance&&item.unit!==balance.unit)return fail('Unité catalogue modifiée : réconciliation requise.');
 let quantityMilli:number,reversesId='';
 if(command.kind==='REVERSAL'){const target=state.entries.get(command.reversesId);if(!target)return fail('Mouvement à corriger absent.');quantityMilli=target.movement.quantityMilli;reversesId=command.reversesId}else quantityMilli=command.quantityMilli;
 const movement:StockMovement={id:command.id,articleId:item.id,designation:balance?.designation??item.designation,unit:balance?.unit??item.unit,date:command.date,kind:command.kind,quantityMilli,reason:command.reason.trim(),reversesId};
 return parseStock({version:1,revision:state.ledger.revision+1,movements:[...state.ledger.movements,movement]})
}
/** Old backups omit stock: preserve it. New backups must extend the exact append-only prefix. */
export function restoredStock(current:unknown,incoming:unknown|undefined):StockLedger{
 const a=parseStock(current);if(incoming===undefined)return a;const b=parseStock(incoming);
 if(b.revision<a.revision||a.movements.some((m,i)=>JSON.stringify(m)!==JSON.stringify(b.movements[i])))return fail('Restauration refusée : journal de stock absent ou en conflit.');
 return b
}
