import {readStockValueRegister} from '../domain/stockValueCommands.ts';
import type {StockValueRegister} from '../domain/stockValueCommands.ts';
import {parseStock} from '../domain/stock.ts';
export type StockValueState={version:1;baseStockRevision:number;register:StockValueRegister};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const canon=(v:unknown):string=>JSON.stringify(v,(_k,x)=>obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export function readStockValueState(stockInput:unknown,raw:unknown):StockValueState{
 const stock=parseStock(stockInput);
 if(!obj(raw)||Object.keys(raw).length!==3||raw.version!==1||typeof raw.baseStockRevision!=='number'||!Number.isSafeInteger(raw.baseStockRevision)||raw.baseStockRevision<0||raw.baseStockRevision>stock.revision||!Object.hasOwn(raw,'register'))throw Error('Base de valorisation invalide.');
 const base=raw.baseStockRevision,{register}=readStockValueRegister(stock,raw.register);
 const receipts=new Set<number>(),corrections=new Set<number>(),positions=new Map(stock.movements.map((m,i)=>[m.id,i+1]));
 for(const r of register.records){
  if(r.stockRevision<base||(r.kind!=='CHECKPOINT'&&r.stockRevision<=base))throw Error('Preuve de valorisation rétroactive.');
  if(r.kind==='RECEIPT')receipts.add(r.stockRevision);
  if(r.kind==='REVERSAL'){if((positions.get(r.reversesId)??0)<=base)throw Error('Correction valorisée d’un mouvement historique refusée.');corrections.add(r.stockRevision);}
 }
 for(let i=base;i<stock.movements.length;i++){
  const m=stock.movements[i];
  if(['OPENING','IN','ADJUST_IN'].includes(m.kind)&&!receipts.has(i+1))throw Error('Entrée sans preuve de valorisation explicite.');
  if(m.kind==='REVERSAL'&&!corrections.has(i+1))throw Error('Correction sans preuve de valorisation explicite.');
 }
 return {version:1,baseStockRevision:base,register};
}
/** The restored quantity prefix is checked by restoredStock before this function.
 * A legacy copy may preserve the exact current quantity history, never extend it
 * without the valuation journal. Incoming new evidence cannot reprice past issues. */
export function restoredStockValue(oldStock:unknown,oldRaw:unknown,nextStock:unknown,nextRaw:unknown):StockValueState|undefined{
 const old=parseStock(oldStock),next=parseStock(nextStock);
 if(oldRaw===undefined){
  if(nextRaw===undefined)return undefined;
  const state=readStockValueState(next,nextRaw);
  if(state.baseStockRevision<old.revision)throw Error('Valorisation rétroactive du stock local refusée.');
  return state;
 }
 const prior=readStockValueState(old,oldRaw);
 if(nextRaw===undefined){
  if(next.revision!==old.revision)throw Error('Ancienne copie : historique de valorisation requis pour étendre le stock.');
  return readStockValueState(next,prior);
 }
 const state=readStockValueState(next,nextRaw);
 if(state.baseStockRevision!==prior.baseStockRevision||state.register.revision<prior.register.revision||prior.register.records.some((r,i)=>canon(r)!==canon(state.register.records[i])))throw Error('Restauration refusée : historique de valorisation absent ou en conflit.');
 for(const r of state.register.records.slice(prior.register.revision)){
  if(r.stockRevision<old.revision||(r.kind!=='CHECKPOINT'&&r.stockRevision<=old.revision))throw Error('Restauration refusée : preuve de valorisation rétroactive.');
 }
 return state;
}
