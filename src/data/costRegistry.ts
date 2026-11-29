import {emptyCostHistory,parseCostHistory} from '../domain/costHistory.ts';
import {emptyAllocations,parseAllocations,validateCombinedCosts} from '../domain/costAllocation.ts';
import type {CostHistory} from '../domain/costHistory.ts';
import type {AllocationHistory,AllocationRefs} from '../domain/costAllocation.ts';
import type {Client,CommercialDocument,CatalogItem} from '../domain/types.ts';
import type {ProjectRegistry} from './projectRegistry.ts';
import type {Ledger} from './expenseLedger.ts';
import {emptyProjects} from '../domain/projects.ts';
export const COSTS_KEY='r20-costs-v1';
export type CostRegistry={version:1;revision:number;enabled:boolean;history:CostHistory;allocations:AllocationHistory};
export const emptyCostRegistry=():CostRegistry=>({version:1,revision:0,enabled:false,history:emptyCostHistory(),allocations:emptyAllocations()});
export function costReferences(clients:readonly Client[],documents:readonly CommercialDocument[],catalog:readonly CatalogItem[],projects?:ProjectRegistry,ledger?:Ledger):AllocationRefs{
 return {costRefs:{catalog,documents},projectRefs:{clients,documents},projects:projects?.state??emptyProjects(),expenses:ledger?.expenses??[]};
}
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const canon=(v:unknown):string=>JSON.stringify(v,(_k,x)=>obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export function readCostRegistry(raw:unknown,refs:AllocationRefs):CostRegistry{
 if(raw===undefined)return emptyCostRegistry();
 if(!obj(raw)||Object.keys(raw).length!==5||!['version','revision','enabled','history','allocations'].every(k=>Object.hasOwn(raw,k))||raw.version!==1||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||raw.revision<0||typeof raw.enabled!=='boolean')throw Error('Registre coûts invalide.');
 const history=parseCostHistory(raw.history,refs.costRefs),allocations=parseAllocations(raw.allocations,refs);
 if(raw.revision<history.revision+allocations.revision)throw Error('Révision coûts incohérente.');
 validateCombinedCosts(history,allocations,refs);
 return{version:1,revision:raw.revision,enabled:raw.enabled,history,allocations};
}
export function restoredCosts(current:unknown,incoming:unknown,currentRefs:AllocationRefs,nextRefs:AllocationRefs):CostRegistry|undefined{
 const old=current===undefined?undefined:readCostRegistry(current,currentRefs);
 if(incoming===undefined)return old===undefined?undefined:readCostRegistry(old,nextRefs);
 const next=readCostRegistry(incoming,nextRefs);
 if(old){
  if(next.revision<old.revision||(next.revision===old.revision&&canon(next)!==canon(old)))throw Error('Restauration refusée : registre coûts ancien ou en conflit.');
  for(const [before,after] of [[old.history.rates,next.history.rates],[old.history.snapshots,next.history.snapshots],[old.allocations.events,next.allocations.events]] as const){
   if(before.length>after.length||before.some((x,i)=>canon(x)!==canon(after[i])))throw Error('Restauration refusée : historique des coûts absent ou en conflit.');
  }
 }
 return next;
}
