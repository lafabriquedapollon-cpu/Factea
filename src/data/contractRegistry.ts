import {prepareContractDraft} from '../domain/contractDraft.ts';
import {occurrenceKey} from '../domain/contractSchedule.ts';
import {localDate} from '../domain/documents.ts';
import {guardProjectReference} from './projectRegistry.ts';
import type {Repository} from './repository.ts';
import type {Client,CommercialDocument} from '../domain/types.ts';
import {readContractRegistry,appendContractCommand} from '../domain/contracts.ts';
import type {ContractRegistry,LifecycleCommand,OccurrenceCommand} from '../domain/contracts.ts';
export const CONTRACTS_KEY='r22-contracts-v1';
export type ContractWorkspace={registry:ContractRegistry;clients:Client[];documents:CommercialDocument[]};
const canonical=(v:unknown):string=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const ordered=(w:ContractWorkspace)=>({registry:w.registry,clients:[...w.clients].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),documents:[...w.documents].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)});
function read(tx:IDBTransaction,done:(w:ContractWorkspace)=>void,fail:(e:unknown)=>void){
 const a=tx.objectStore('settings').get(CONTRACTS_KEY),b=tx.objectStore('clients').getAll(),d=tx.objectStore('documents').getAll();let n=3;
 const finish=()=>{if(--n)return;try{const clients=b.result as Client[],documents=d.result as CommercialDocument[];done({registry:readContractRegistry(a.result,{clients,documents}).registry,clients,documents})}catch(e){fail(e)}};
 a.onsuccess=finish;b.onsuccess=finish;d.onsuccess=finish;
}
export function readContractWorkspace(repo:Repository):Promise<ContractWorkspace>{return repo.transaction(['settings','clients','documents'],'readonly',(tx,set,fail)=>read(tx,set,fail))}
export function mutateContracts(repo:Repository,expected:ContractWorkspace,command:LifecycleCommand,today:string):Promise<ContractWorkspace>{
 return repo.costTransaction(['settings','clients'],(tx,set,fail)=>read(tx,current=>{
  if(!expected||canonical(ordered(current))!==canonical(ordered(expected)))throw Error('Contrats ou clients modifiés : actualisez.');
  if(!['ENABLE','CREATE','REVISE','STATUS'].includes(command?.kind))throw Error('Utilisez la commande dédiée aux échéances.');
  const registry=appendContractCommand(current.registry,current.registry.revision,command,current,today);
  tx.objectStore('settings').put(registry,CONTRACTS_KEY);set({...current,registry});
 },fail));
}
/** Run before and after all existing commercial graph mutations, even with module OFF. */
export function guardContractGraph(tx:IDBTransaction,done:()=>void,fail:(e:unknown)=>void){
 const a=tx.objectStore('settings').get(CONTRACTS_KEY);a.onsuccess=()=>{try{if(a.result===undefined){done();return}read(tx,()=>done(),fail)}catch(e){fail(e)}};
}

export type OccurrenceAction={kind:'PREPARE';contractId:string;scheduledDate:string;confirmed:true}|{kind:'SKIP'|'ABANDON';contractId:string;scheduledDate:string;confirmed:true;reason:string};
export function mutateOccurrence(repo:Repository,expected:ContractWorkspace,action:OccurrenceAction,now=new Date()):Promise<ContractWorkspace>{
 return repo.costTransaction(['settings','clients','documents'],(tx,set,fail)=>read(tx,current=>{
  if(!expected||canonical(ordered(current))!==canonical(ordered(expected)))throw Error('Contrats, clients ou documents modifiés : actualisez.');
  if(!action||action.confirmed!==true||!Number.isFinite(now.getTime()))throw Error('Confirmation explicite obligatoire.');
  const today=localDate(now),r=readContractRegistry(current.registry,current),key=occurrenceKey(action.contractId,action.scheduledDate),prior=r.handled.find(o=>o.key===key);
  const docs=tx.objectStore('documents'),settings=tx.objectStore('settings');
  const commit=(command:OccurrenceCommand,documents:CommercialDocument[],write:()=>void)=>{
   const next=appendContractCommand(current.registry,current.registry.revision,command,{clients:current.clients,documents},today,current);
   write();settings.put(next,CONTRACTS_KEY);set({...current,registry:next,documents});
  };
  if(action.kind==='PREPARE'&&Object.keys(action).length===4){
   const p=prepareContractDraft(current.registry,current.clients,current.documents,r.handled.map(o=>o.key),{contractId:action.contractId,scheduledDate:action.scheduledDate,confirmed:true},now);
   if(r.handled.some(o=>o.documentId===p.draft.id))throw Error('Identifiant contractuel déjà réservé.');
   commit({kind:'PREPARE',id:action.contractId,scheduledDate:action.scheduledDate,documentId:p.draft.id},[...current.documents,p.draft],()=>docs.add(p.draft));
  }else if(action.kind==='SKIP'&&Object.keys(action).length===5){
   commit({kind:'SKIP',id:action.contractId,scheduledDate:action.scheduledDate,reason:action.reason},current.documents,()=>{});
  }else if(action.kind==='ABANDON'&&Object.keys(action).length===5){
   const d=current.documents.find(d=>d.id===prior?.documentId);if(prior?.status!=='PREPARED'||!d||d.status!=='DRAFT')throw Error('Seul un brouillon contractuel peut être abandonné.');
   guardProjectReference(tx,{store:'documents',remove:d.id},()=>{try{commit({kind:'ABANDON',id:action.contractId,scheduledDate:action.scheduledDate,reason:action.reason},current.documents.filter(x=>x.id!==d.id),()=>docs.delete(d.id))}catch(e){fail(e)}},fail);
  }else throw Error('Action échéance invalide.');
 },fail));
}
