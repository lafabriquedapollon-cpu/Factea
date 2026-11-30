import {parseStock,STOCK_MAX_MOVEMENTS,STOCK_MAX_QUANTITY} from './stock.ts';
import type {StockKind} from './stock.ts';
export type ValuationCertainty='CONFIRMED'|'ESTIMATED';
type Valued={valueCents:number|null;certainty:ValuationCertainty|'UNKNOWN'};
type Evidence={id:string;stockRevision:number;totalCents:number;certainty:ValuationCertainty;reason:string};
export type ValuationEvent=(Evidence&{kind:'RECEIPT';movementId:string})|(Evidence&{kind:'CHECKPOINT';articleId:string;quantityMilli:number})|{id:string;stockRevision:number;kind:'REVERSAL';movementId:string;reversesId:string;reason:string};
export type ValuationLedger={version:1;revision:number;events:ValuationEvent[]};
export type ValuedBalance=Valued&{articleId:string;unit:string;quantityMilli:number};
export type ValuedMovement={movementId:string;articleId:string;kind:StockKind;deltaMilli:number;quantityMilli:number;inCostCents:number|null;outCostCents:number|null;movementCertainty:ValuationCertainty|'UNKNOWN'|'NOT_APPLICABLE';balance:Valued};
export type ValuationCheckpoint={id:string;articleId:string;stockRevision:number;quantityMilli:number;before:Valued;after:Valued;reason:string};
const MAX_EVENTS=STOCK_MAX_MOVEMENTS*2;
const fail=(message:string):never=>{throw Error(message)};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const integer=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const bounded=(x:unknown,max:number):x is string=>typeof x==='string'&&x.length>0&&x.length<=max&&x===x.trim()&&!/[\u0000-\u001f\u007f]/.test(x);
const keys=(x:Record<string,unknown>,k:readonly string[])=>Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const certainty=(x:unknown):x is ValuationCertainty=>x==='CONFIRMED'||x==='ESTIMATED';
const safe=(n:bigint):number=>{if(n<0n||n>BigInt(Number.MAX_SAFE_INTEGER))return fail('Valeur de stock hors limite sûre.');return Number(n)};
const zero=():Valued=>({valueCents:0,certainty:'CONFIRMED'});
const unknown=():Valued=>({valueCents:null,certainty:'UNKNOWN'});
const incoming=(k:StockKind)=>k==='OPENING'||k==='IN'||k==='ADJUST_IN';
const common=['id','stockRevision','totalCents','certainty','reason','kind'];
export const emptyValuation=():ValuationLedger=>({version:1,revision:0,events:[]});
function parseEvent(raw:unknown,maxRevision:number):ValuationEvent{
 if(obj(raw)&&raw.kind==='REVERSAL'&&keys(raw,['id','stockRevision','kind','movementId','reversesId','reason'])&&bounded(raw.id,200)&&integer(raw.stockRevision)&&raw.stockRevision>=1&&raw.stockRevision<=maxRevision&&bounded(raw.movementId,200)&&bounded(raw.reversesId,200)&&bounded(raw.reason,500))return {id:raw.id,stockRevision:raw.stockRevision,kind:'REVERSAL',movementId:raw.movementId,reversesId:raw.reversesId,reason:raw.reason};
 if(!obj(raw)||!bounded(raw.id,200)||!integer(raw.stockRevision)||raw.stockRevision<1||raw.stockRevision>maxRevision||!integer(raw.totalCents)||!certainty(raw.certainty)||!bounded(raw.reason,500))return fail('Preuve de valorisation invalide.');
 const e={id:raw.id,stockRevision:raw.stockRevision,totalCents:raw.totalCents,certainty:raw.certainty,reason:raw.reason};
 if(raw.kind==='RECEIPT'&&keys(raw,[...common,'movementId'])&&bounded(raw.movementId,200))return {...e,kind:'RECEIPT',movementId:raw.movementId};
 if(raw.kind==='CHECKPOINT'&&keys(raw,[...common,'articleId','quantityMilli'])&&bounded(raw.articleId,200)&&integer(raw.quantityMilli)&&raw.quantityMilli<=STOCK_MAX_QUANTITY)return {...e,kind:'CHECKPOINT',articleId:raw.articleId,quantityMilli:raw.quantityMilli};
 return fail('Événement de valorisation invalide.');
}
/** Allocate exact integer cents by moving weighted-average cost. Half-up for a partial
 * issue, and all residual cents on the last issue. No unit-cost rounding in the pool. */
export function issueCostCents(totalCents:number,balanceMilli:number,issueMilli:number):number{
 if(!integer(totalCents)||!integer(balanceMilli)||balanceMilli<1||balanceMilli>STOCK_MAX_QUANTITY||!integer(issueMilli)||issueMilli<1||issueMilli>balanceMilli)return fail('Sortie valorisée incompatible.');
 if(issueMilli===balanceMilli)return totalCents;
 const b=BigInt(balanceMilli),n=BigInt(totalCents)*BigInt(issueMilli);
 return safe((2n*n+b)/(2n*b));
}
/** Replay the immutable quantity ledger plus a distinct, strictly ordered evidence journal.
 * A missing receipt contaminates the remaining pool, never turns it into a zero-cost pool.
 * A zero balance has exactly zero current value, even if the cost of a previous issue is unknown.
 * Legacy reversals without a correction proof remain deliberately unvalued.
 * A checkpoint establishes a new prospective basis; earlier issue values are never rewritten. */
export function replayValuation(stockInput:unknown,input:unknown){
 const stock=parseStock(stockInput);
 if(!obj(input)||!keys(input,['version','revision','events'])||input.version!==1||!Array.isArray(input.events)||input.events.length>MAX_EVENTS||input.revision!==input.events.length)return fail('Journal de valorisation invalide.');
 const events:ValuationEvent[]=[],seen=new Set<string>(),byRevision=new Map<number,ValuationEvent[]>();
 let last=0;
 for(const raw of input.events){
  const e=parseEvent(raw,stock.revision);
  if(seen.has(e.id)||e.stockRevision<last)return fail('Preuve dupliquée ou hors ordre.');
  const group=byRevision.get(e.stockRevision)??[];
  if(e.kind!=='CHECKPOINT'&&group.length)return fail('Coût d’entrée enregistré après une autre preuve de la même révision.');
  group.push(e);byRevision.set(e.stockRevision,group);seen.add(e.id);last=e.stockRevision;events.push(e)
 }
 const balances=new Map<string,ValuedBalance>(),deltas=new Map<string,number>(),movements:ValuedMovement[]=[],checkpoints:ValuationCheckpoint[]=[];
 const beforeById=new Map<string,Valued>(),movementById=new Map<string,ValuedMovement>(),lastChange=new Map<string,string>(),previousChange=new Map<string,string|undefined>();
 const val=(b:Valued):Valued=>({valueCents:b.valueCents,certainty:b.certainty});
 for(const [index,m] of stock.movements.entries()){
  const group=byRevision.get(index+1)??[],receipt=group[0]?.kind==='RECEIPT'?group[0]:undefined,correction=group[0]?.kind==='REVERSAL'?group[0]:undefined;
  const old=balances.get(m.articleId)??{articleId:m.articleId,unit:m.unit,quantityMilli:0,...zero()};
  const delta=m.kind==='REVERSAL'?-deltas.get(m.reversesId)!:incoming(m.kind)?m.quantityMilli:-m.quantityMilli;
  const quantityMilli=old.quantityMilli+delta;deltas.set(m.id,delta);
  if(receipt&&(!incoming(m.kind)||receipt.movementId!==m.id||delta===0&&receipt.totalCents!==0))return fail('Coût d’entrée incompatible avec le mouvement.');
  let next:Valued=unknown(),inCostCents:number|null=null,outCostCents:number|null=null,movementCertainty:ValuedMovement['movementCertainty']='UNKNOWN';
  if(correction&&(m.kind!=='REVERSAL'||correction.movementId!==m.id||correction.reversesId!==m.reversesId))return fail('Preuve de correction incompatible.');
  if(m.kind==='REVERSAL'){
   if(correction){const target=movementById.get(m.reversesId),before=beforeById.get(m.reversesId);if(!target||!before||lastChange.get(m.articleId)!==m.reversesId)return fail('Correction exacte impossible après un autre mouvement ou inventaire.');next=val(before);inCostCents=target.outCostCents;outCostCents=target.inCostCents;movementCertainty=target.movementCertainty;}
   else next=quantityMilli===0?zero():unknown();
  }
  else if(incoming(m.kind)){
   if(delta===0){next=zero();inCostCents=0;movementCertainty='CONFIRMED'}
   else if(receipt){inCostCents=receipt.totalCents;movementCertainty=receipt.certainty;
    if(old.valueCents!==null)next={valueCents:safe(BigInt(old.valueCents)+BigInt(receipt.totalCents)),certainty:old.certainty==='ESTIMATED'||receipt.certainty==='ESTIMATED'?'ESTIMATED':'CONFIRMED'}
   }
  }else{
   if(old.valueCents!==null){outCostCents=issueCostCents(old.valueCents,old.quantityMilli,-delta);movementCertainty=old.certainty==='ESTIMATED'?'ESTIMATED':'CONFIRMED';next={valueCents:old.valueCents-outCostCents,certainty:movementCertainty}}
   if(quantityMilli===0)next=zero()
  }
  balances.set(m.articleId,{articleId:m.articleId,unit:m.unit,quantityMilli,...next});
  const result:ValuedMovement={movementId:m.id,articleId:m.articleId,kind:m.kind,deltaMilli:delta,quantityMilli,inCostCents,outCostCents,movementCertainty,balance:val(next)};
  beforeById.set(m.id,val(old));movementById.set(m.id,result);previousChange.set(m.id,lastChange.get(m.articleId));
  if(correction){const previous=previousChange.get(m.reversesId);if(previous)lastChange.set(m.articleId,previous);else lastChange.delete(m.articleId)}else lastChange.set(m.articleId,m.id);movements.push(result);
  for(const e of group)if(e.kind==='CHECKPOINT'){
   const b=balances.get(e.articleId);
   if(!b||b.quantityMilli!==e.quantityMilli||(!b.quantityMilli&&e.totalCents!==0))return fail('Inventaire valorisé incompatible avec le solde de cette révision.');
   const after:Valued=e.quantityMilli===0?zero():{valueCents:e.totalCents,certainty:e.certainty};
   checkpoints.push({id:e.id,articleId:e.articleId,stockRevision:e.stockRevision,quantityMilli:e.quantityMilli,before:val(b),after:val(after),reason:e.reason});
   balances.set(e.articleId,{...b,...after});lastChange.delete(e.articleId)
  }
 }
 const items=[...balances.values()].sort((a,b)=>a.articleId<b.articleId?-1:a.articleId>b.articleId?1:0);
 let confirmed=0n,estimated=0n,unknownItems=0;
 for(const i of items){if(i.valueCents===null)unknownItems++;else if(i.certainty==='ESTIMATED')estimated+=BigInt(i.valueCents);else confirmed+=BigInt(i.valueCents)}
 const knownSubtotalCents=safe(confirmed+estimated);
 const ledger:ValuationLedger={version:1,revision:events.length,events};
 const correctableMovementIds=[...lastChange.values()].filter(id=>{const m=movementById.get(id)!;return m.kind!=='OPENING'&&m.kind!=='REVERSAL'});
 return {ledger,stockRevision:stock.revision,items,movements,checkpoints,correctableMovementIds,confirmedCents:safe(confirmed),estimatedCents:safe(estimated),knownSubtotalCents,unknownItems,totalValueCents:unknownItems?null:knownSubtotalCents};
}
/** Pure proposal only. Caller must atomically validate quantity, profile, valuation revisions
 * and actual current journal before any write; receipt evidence must be tied to the new movement. */
export function appendValuation(stockInput:unknown,expectedStockRevision:number,input:unknown,expectedRevision:number,event:ValuationEvent):ValuationLedger{
 const current=replayValuation(stockInput,input);
 if(current.stockRevision!==expectedStockRevision||current.ledger.revision!==expectedRevision||event?.stockRevision!==current.stockRevision)return fail('Stock ou valorisation modifié : actualisez.');
 return replayValuation(stockInput,{version:1,revision:current.ledger.revision+1,events:[...current.ledger.events,event]}).ledger;
}
