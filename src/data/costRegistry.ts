import {parseExpenseReviews,addExpenseReview} from '../domain/expenseReviews.ts';
import type {ExpenseReview} from '../domain/expenseReviews.ts';
import type {AllocationTarget} from '../domain/costAllocation.ts';
import type {Repository} from './repository.ts';
import {LEDGER_KEY,storedLedger} from './expenseLedger.ts';
import {PROJECTS_KEY,readProjectRegistry} from './projectRegistry.ts';
import type {CostCommand} from '../domain/costHistory.ts';
import type {AllocationCommand} from '../domain/costAllocation.ts';
import {emptyCostHistory,parseCostHistory,applyCostCommand} from '../domain/costHistory.ts';
import {emptyAllocations,parseAllocations,validateCombinedCosts,applyAllocationCommand} from '../domain/costAllocation.ts';
import type {CostHistory} from '../domain/costHistory.ts';
import type {AllocationHistory,AllocationRefs} from '../domain/costAllocation.ts';
import type {Client,CommercialDocument,CatalogItem} from '../domain/types.ts';
import type {ProjectRegistry} from './projectRegistry.ts';
import type {Ledger} from './expenseLedger.ts';
import {emptyProjects} from '../domain/projects.ts';
export const COSTS_KEY='r20-costs-v1';
export type CostRegistry={version:1;revision:number;enabled:boolean;history:CostHistory;allocations:AllocationHistory;reviews?:ExpenseReview[]};
export const emptyCostRegistry=():CostRegistry=>({version:1,revision:0,enabled:false,history:emptyCostHistory(),allocations:emptyAllocations()});
export function costReferences(clients:readonly Client[],documents:readonly CommercialDocument[],catalog:readonly CatalogItem[],projects?:ProjectRegistry,ledger?:Ledger):AllocationRefs{
 return {costRefs:{catalog,documents},projectRefs:{clients,documents},projects:projects?.state??emptyProjects(),expenses:ledger?.expenses??[]};
}
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const canon=(v:unknown):string=>JSON.stringify(v,(_k,x)=>obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export function readCostRegistry(raw:unknown,refs:AllocationRefs):CostRegistry{
 if(raw===undefined)return emptyCostRegistry();
 if(!obj(raw)||Object.keys(raw).length!==(Object.hasOwn(raw,'reviews')?6:5)||!['version','revision','enabled','history','allocations'].every(k=>Object.hasOwn(raw,k))||raw.version!==1||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||raw.revision<0||typeof raw.enabled!=='boolean')throw Error('Registre coûts invalide.');
 const history=parseCostHistory(raw.history,refs.costRefs),allocations=parseAllocations(raw.allocations,refs);
 const reviews=Object.hasOwn(raw,'reviews')?parseExpenseReviews(raw.reviews,history,allocations,refs):undefined;
 if(raw.revision<history.revision+allocations.revision+(reviews?.length??0))throw Error('Révision coûts incohérente.');
 validateCombinedCosts(history,allocations,refs);
 return{version:1,revision:raw.revision,enabled:raw.enabled,history,allocations,...(reviews!==undefined?{reviews}:{})};
}
export function restoredCosts(current:unknown,incoming:unknown,currentRefs:AllocationRefs,nextRefs:AllocationRefs):CostRegistry|undefined{
 const old=current===undefined?undefined:readCostRegistry(current,currentRefs);
 if(incoming===undefined)return old===undefined?undefined:readCostRegistry(old,nextRefs);
 const next=readCostRegistry(incoming,nextRefs);
 if(old){
  if(next.revision<old.revision||(next.revision===old.revision&&canon(next)!==canon(old)))throw Error('Restauration refusée : registre coûts ancien ou en conflit.');
  for(const [before,after] of [[old.history.rates,next.history.rates],[old.history.snapshots,next.history.snapshots],[old.allocations.events,next.allocations.events],[old.reviews??[],next.reviews??[]]] as const){
   if(before.length>after.length||before.some((x,i)=>canon(x)!==canon(after[i])))throw Error('Restauration refusée : historique des coûts absent ou en conflit.');
  }
 }
 return next;
}

export type CostWorkspace={registry:CostRegistry;refs:AllocationRefs;projectsEnabled:boolean;documents:CommercialDocument[]};
export type CostRegistryCommand={kind:'ENABLE';enabled:boolean}|{kind:'HISTORY';command:CostCommand}|{kind:'ALLOCATION';command:AllocationCommand}|{kind:'REVIEW';review:{id:string;target:AllocationTarget;reason:string}};
const COST_STORES=['settings','clients','documents','catalog'] as const;
/** Read all references under the same transaction; no await inside IndexedDB callbacks. */
function workspace(tx:IDBTransaction,raw:unknown,done:(w:CostWorkspace)=>void,fail:(e:unknown)=>void){
 const s=tx.objectStore('settings'),p=s.get(PROJECTS_KEY),l=s.get(LEDGER_KEY),cl=tx.objectStore('clients').getAll(),d=tx.objectStore('documents').getAll(),ca=tx.objectStore('catalog').getAll();let pending=5;
 const finish=()=>{if(--pending)return;try{
  const projects=readProjectRegistry(p.result,{clients:cl.result,documents:d.result}),refs=costReferences(cl.result,d.result,ca.result,projects,storedLedger(l.result));
  done({registry:readCostRegistry(raw,refs),refs,projectsEnabled:projects.enabled,documents:d.result});
 }catch(e){fail(e)}};
 p.onsuccess=finish;l.onsuccess=finish;cl.onsuccess=finish;d.onsuccess=finish;ca.onsuccess=finish;
}
function readWorkspace(tx:IDBTransaction,done:(w:CostWorkspace)=>void,fail:(e:unknown)=>void){
 const r=tx.objectStore('settings').get(COSTS_KEY);r.onsuccess=()=>{try{workspace(tx,r.result,done,fail)}catch(e){fail(e)}};
}
export function guardCostGraph(tx:IDBTransaction,done:()=>void,fail:(e:unknown)=>void){
 const r=tx.objectStore('settings').get(COSTS_KEY);r.onsuccess=()=>{try{if(r.result===undefined){done();return}workspace(tx,r.result,()=>done(),fail)}catch(e){fail(e)}};
}
export function guardCostDocumentPut(tx:IDBTransaction,value:CommercialDocument,done:()=>void,fail:(e:unknown)=>void){
 const r=tx.objectStore('settings').get(COSTS_KEY);r.onsuccess=()=>{try{
  if(r.result===undefined){done();return}
  workspace(tx,r.result,w=>{
   const h=w.registry,referenced=h.history.snapshots.some(x=>x.documentId===value.id)||h.allocations.events.some(x=>x.kind==='ALLOCATE'&&x.allocation.target.kind==='DOCUMENT'&&x.allocation.target.id===value.id);
   if(referenced&&canon(w.refs.costRefs.documents.find(x=>x.id===value.id))!==canon(value))throw Error('Document avec historique de coûts : utilisez les commandes métier.');
   done();
  },fail);
 }catch(e){fail(e)}};
}
export function readCostWorkspace(repo:Repository):Promise<CostWorkspace>{return repo.transaction([...COST_STORES],'readonly',(tx,set,fail)=>readWorkspace(tx,set,fail))}
export function mutateCosts(repo:Repository,expected:CostWorkspace,command:CostRegistryCommand):Promise<CostRegistry>{
 return repo.transaction([...COST_STORES],'readwrite',(tx,set,fail)=>readWorkspace(tx,current=>{
  if(canon(current)!==canon(expected))throw Error('Coûts ou références modifiés : actualisez.');
  const old=current.registry;
  if(!obj(command))throw Error('Commande coûts invalide.');
  let next=old;
  if(command.kind==='ENABLE'&&Object.keys(command).length===2&&typeof command.enabled==='boolean'){
   if(old.enabled!==command.enabled)next={...old,enabled:command.enabled};
  }else if(command.kind==='HISTORY'&&Object.keys(command).length===2){
   if(!old.enabled)throw Error('Module coûts désactivé.');
   next={...old,history:applyCostCommand(old.history,old.history.revision,command.command,current.refs.costRefs,new Date().toISOString())};
  }else if(command.kind==='ALLOCATION'&&Object.keys(command).length===2){
   if(!old.enabled)throw Error('Module coûts désactivé.');
   if(command.command?.kind==='ALLOCATE'&&command.command.allocation?.target?.kind==='PROJECT'&&!current.projectsEnabled)throw Error('Module dossiers désactivé.');
   next={...old,allocations:applyAllocationCommand(old.allocations,old.allocations.revision,command.command,current.refs,new Date().toISOString())};
  }else if(command.kind==='REVIEW'&&Object.keys(command).length===2){
   if(!old.enabled)throw Error('Module coûts désactivé.');
   if(command.review?.target?.kind==='PROJECT'&&!current.projectsEnabled)throw Error('Module dossiers désactivé.');
   next={...old,reviews:addExpenseReview(old.reviews??[],command.review,old.history,old.allocations,current.refs,new Date().toISOString())};
  }else throw Error('Commande coûts invalide.');
  if(next!==old){
   if(old.revision===Number.MAX_SAFE_INTEGER)throw Error('Révision coûts épuisée.');
   next=readCostRegistry({...next,revision:old.revision+1},current.refs);
   tx.objectStore('settings').put(next,COSTS_KEY);
  }
  set(next);
 },fail));
}
