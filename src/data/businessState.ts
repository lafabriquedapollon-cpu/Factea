import {readQaCredits,type QaCreditReturn} from '../domain/qaCreditReturn.ts';
import {proposeImportReceipt,type ImportReceipt} from '../domain/importReceipt.ts';
import {deliveryCoverage,proposeDelivery} from '../domain/stockDelivery.ts';
import type {DeliveryCommand} from '../domain/stockDelivery.ts';
import type {CommercialDocument} from '../domain/types.ts';
import {emptyStockValueRegister,proposeStockValue,readStockValueRegister} from '../domain/stockValueCommands.ts';
import type {ValueCommand} from '../domain/stockValueCommands.ts';
import {readStockValueState,restoredStockValue} from './stockValueState.ts';
import type {StockValueState} from './stockValueState.ts';
import type {Repository} from './repository.ts';
import type {CatalogItem} from '../domain/types.ts';
import {emptyBusinessProfile,parseBusinessProfile,validateBusinessStock,applyBusinessCommand,applyProfiledStockCommand} from '../domain/businessProfile.ts';
import type {BusinessProfile,BusinessCommand} from '../domain/businessProfile.ts';
import {emptyStock,parseStock,restoredStock} from '../domain/stock.ts';
import type {StockLedger,StockCommand} from '../domain/stock.ts';
export const BUSINESS_KEY='r16-business-state-v1';
export type BusinessState={version:1;profile:BusinessProfile;stock:StockLedger;valuation?:StockValueState;qaCredits?:QaCreditReturn[]};
export const emptyBusinessState=():BusinessState=>({version:1,profile:emptyBusinessProfile(),stock:emptyStock()});
export function parseBusinessState(raw:unknown,catalog:readonly CatalogItem[]):BusinessState{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||(raw as BusinessState).version!==1)throw Error('État métier invalide.');
 const v=raw as BusinessState,profile=parseBusinessProfile(v.profile),stock=parseStock(v.stock);
 validateBusinessStock(profile,stock,catalog);
 const valuation=v.valuation===undefined?undefined:readStockValueState(stock,v.valuation);
 if(v.qaCredits!==undefined&&!valuation)throw Error('Avoirs QA sans valorisation.');
 return {version:1,profile,stock,...(valuation?{valuation}:{}),...(v.qaCredits===undefined?{}:{qaCredits:readQaCredits(v.qaCredits,stock,valuation!.register)})};
}
export function storedBusinessState(raw:unknown,catalog:readonly CatalogItem[]):BusinessState{return raw===undefined?emptyBusinessState():parseBusinessState(raw,catalog)}
/** Historical state is append-only; older copies cannot silently remove settings or stock. */
export function restoredBusinessState(current:unknown,incoming:BusinessState|undefined,catalog:readonly CatalogItem[]):BusinessState|undefined{
 if(incoming?.qaCredits!==undefined||(current as BusinessState|undefined)?.qaCredits!==undefined)throw Error('Registre d’avoirs fictifs : restauration interdite, repartir d’une fixture vierge.');
 if(current===undefined)return incoming===undefined?undefined:parseBusinessState(incoming,catalog);
 // Incoming catalog may differ; validate preserved state against the proposed catalog when keeping it.
 const raw=current as BusinessState;
 if(!raw||raw.version!==1)throw Error('État métier invalide.');
 const oldProfile=parseBusinessProfile(raw.profile),oldStock=parseStock(raw.stock);
 if(incoming===undefined)return parseBusinessState(raw,catalog);
 const next=parseBusinessState(incoming,catalog);restoredStock(oldStock,next.stock);
 const valuation=restoredStockValue(oldStock,raw.valuation,next.stock,next.valuation);
 if(next.profile.revision<oldProfile.revision||(next.profile.revision===oldProfile.revision&&JSON.stringify(next.profile)!==JSON.stringify(oldProfile)))throw Error('Restauration refusée : profil métier ancien ou en conflit.');
 for(const c of oldProfile.classifications)if(!next.profile.classifications.some(n=>n.articleId===c.articleId))throw Error('Restauration refusée : classification locale absente.');
 return {...next,...(valuation===undefined?{}:{valuation})}
}
function transact<T>(repo:Repository,mode:IDBTransactionMode,fn:(state:BusinessState,catalog:CatalogItem[],write:(s:BusinessState)=>void)=>T):Promise<T>{
 return repo.transaction(['settings','catalog'],mode,(tx,set,fail)=>{const settings=tx.objectStore('settings'),a=settings.get(BUSINESS_KEY),b=tx.objectStore('catalog').getAll();let pending=2;const done=()=>{if(--pending)return;try{const catalog=b.result as CatalogItem[],state=storedBusinessState(a.result,catalog);set(fn(state,catalog,next=>settings.put(parseBusinessState(next,catalog),BUSINESS_KEY)))}catch(e){fail(e)}};a.onsuccess=done;b.onsuccess=done})
}
export const readBusinessState=(repo:Repository)=>transact(repo,'readonly',state=>state);
export function mutateBusinessProfile(repo:Repository,expectedProfile:number,expectedStock:number,command:BusinessCommand):Promise<BusinessState>{
 return transact(repo,'readwrite',(s,catalog,write)=>{if(s.stock.revision!==expectedStock)throw Error('Journal de stock modifié : actualisez.');const next:BusinessState={...s,profile:applyBusinessCommand(s.profile,expectedProfile,command,s.stock,catalog)};write(next);return next})
}
export function mutateStock(repo:Repository,expectedProfile:number,expectedStock:number,command:StockCommand,today:string):Promise<BusinessState>{
 return transact(repo,'readwrite',(s,catalog,write)=>{if(s.valuation!==undefined)throw Error('Stock valorisé : utilisez les commandes de valorisation.');const next:BusinessState={...s,stock:applyProfiledStockCommand(s.profile,expectedProfile,s.stock,expectedStock,command,catalog,today)};write(next);return next})
}

export const readBusinessSnapshot=(repo:Repository)=>transact(repo,'readonly',(state,catalog)=>({state,catalog}));

export type StockValueWorkspace={state:BusinessState;catalog:CatalogItem[];documents:CommercialDocument[]};
export type StockValueMutation={kind:'ACTIVATE'}|ValueCommand|DeliveryCommand|ImportReceipt;
const canonical=(v:unknown):string=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
function sameWorkspace(a:StockValueWorkspace,b:StockValueWorkspace){
 const sort=<T extends {id:string}>(xs:readonly T[])=>[...xs].sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
 const ordered=(w:StockValueWorkspace)=>({state:w.state,catalog:sort(w.catalog),documents:sort(w.documents)});
 return canonical(ordered(a))===canonical(ordered(b));
}
function valueTransact<T>(repo:Repository,mode:IDBTransactionMode,fn:(w:StockValueWorkspace,write:(s:BusinessState)=>void)=>T):Promise<T>{
 return repo.transaction(['settings','catalog','documents'],mode,(tx,set,fail)=>{const s=tx.objectStore('settings'),a=s.get(BUSINESS_KEY),b=tx.objectStore('catalog').getAll(),d=tx.objectStore('documents').getAll();let n=3;const done=()=>{if(--n)return;try{const catalog=b.result as CatalogItem[],documents=d.result as CommercialDocument[],state=storedBusinessState(a.result,catalog);validateStockDeliveryRefs(state,documents);set(fn({state,catalog,documents},next=>{const checked=parseBusinessState(next,catalog);validateStockDeliveryRefs(checked,documents);s.put(checked,BUSINESS_KEY)}))}catch(e){fail(e)}};a.onsuccess=done;b.onsuccess=done;d.onsuccess=done});
}
export const readStockValueWorkspace=(repo:Repository):Promise<StockValueWorkspace>=>valueTransact(repo,'readonly',w=>w);
export function validateStockDeliveryRefs(state:BusinessState|undefined,docs:readonly CommercialDocument[]){if(state?.valuation?.register.records.some(r=>r.kind==='DELIVERY'))deliveryCoverage(state.stock,state.valuation.register,docs)}
export function guardStockDeliveryGraph(tx:IDBTransaction,done:()=>void,fail:(e:unknown)=>void){const a=tx.objectStore('settings').get(BUSINESS_KEY);a.onsuccess=()=>{try{if(a.result?.valuation===undefined){done();return}const b=tx.objectStore('catalog').getAll(),d=tx.objectStore('documents').getAll();let n=2;const finish=()=>{if(--n)return;try{validateStockDeliveryRefs(storedBusinessState(a.result,b.result),d.result);done()}catch(e){fail(e)}};b.onsuccess=finish;d.onsuccess=finish}catch(e){fail(e)}}}

export function stockValueReport(w:Pick<StockValueWorkspace,'state'|'catalog'>){
 const s=parseBusinessState(w.state,w.catalog);
 if(!s.profile.stockEnabled||!s.valuation)throw Error('Valorisation du stock non activée.');
 return readStockValueRegister(s.stock,s.valuation.register).valuation;
}
/** One read/write transaction over settings/catalog. The quantity and proof journals
 * are committed as one validated BusinessState, never as two independent writes.
 * The entire reviewed state and catalogue are compared, not just revision counters. */
export function mutateStockValue(repo:Repository,expected:StockValueWorkspace,command:StockValueMutation,today:string):Promise<StockValueWorkspace>{
 return valueTransact(repo,'readwrite',({state,catalog,documents},write)=>{
  if(!expected||!sameWorkspace({state,catalog,documents},expected))throw Error('Stock, profil, valorisation ou catalogue modifié : actualisez.');
  if(!state.profile.stockEnabled)throw Error('Gestion de stock désactivée.');
  let next:BusinessState;
  if(command?.kind==='ACTIVATE'){
   if(Object.keys(command).length!==1||state.valuation!==undefined)throw Error('Activation de valorisation invalide ou déjà effectuée.');
   next={...state,valuation:{version:1,baseStockRevision:state.stock.revision,register:emptyStockValueRegister()}};
  }else{
   const valuation=state.valuation;if(!valuation)throw Error('Activez d’abord la valorisation du stock.');
   const revisions={profileRevision:state.profile.revision,stockRevision:state.stock.revision,valueRevision:valuation.register.revision};
   const proposal=command.kind==='IMPORT_RECEIPT'?proposeImportReceipt(state.profile,state.stock,valuation.register,command,catalog,today):command.kind==='DELIVERY'?proposeDelivery(state.profile,state.stock,valuation.register,revisions,command,catalog,documents,today):proposeStockValue(state.profile,state.stock,valuation.register,revisions,command,catalog,today);
   next={...state,stock:proposal.stock,valuation:{...valuation,register:proposal.register}};
  }
  next=parseBusinessState(next,catalog);write(next);
  return {state:next,catalog,documents};
 });
}
