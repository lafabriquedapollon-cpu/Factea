import type {Repository} from './repository.ts';
import type {Client} from '../domain/types.ts';
import {readContractRegistry,appendContractCommand} from '../domain/contracts.ts';
import type {ContractRegistry,ContractCommand} from '../domain/contracts.ts';
export const CONTRACTS_KEY='r22-contracts-v1';
export type ContractWorkspace={registry:ContractRegistry;clients:Client[]};
const canonical=(v:unknown):string=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const ordered=(w:ContractWorkspace)=>({registry:w.registry,clients:[...w.clients].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)});
function read(tx:IDBTransaction,done:(w:ContractWorkspace)=>void,fail:(e:unknown)=>void){
 const a=tx.objectStore('settings').get(CONTRACTS_KEY),b=tx.objectStore('clients').getAll();let n=2;
 const finish=()=>{if(--n)return;try{const clients=b.result as Client[];done({registry:readContractRegistry(a.result,{clients}).registry,clients})}catch(e){fail(e)}};
 a.onsuccess=finish;b.onsuccess=finish;
}
export function readContractWorkspace(repo:Repository):Promise<ContractWorkspace>{return repo.transaction(['settings','clients'],'readonly',(tx,set,fail)=>read(tx,set,fail))}
export function mutateContracts(repo:Repository,expected:ContractWorkspace,command:ContractCommand,today:string):Promise<ContractWorkspace>{
 return repo.costTransaction(['settings','clients'],(tx,set,fail)=>read(tx,current=>{
  if(!expected||canonical(ordered(current))!==canonical(ordered(expected)))throw Error('Contrats ou clients modifiés : actualisez.');
  const registry=appendContractCommand(current.registry,current.registry.revision,command,{clients:current.clients},today);
  tx.objectStore('settings').put(registry,CONTRACTS_KEY);set({registry,clients:current.clients});
 },fail));
}
/** Run before and after all existing commercial graph mutations, even with module OFF. */
export function guardContractGraph(tx:IDBTransaction,done:()=>void,fail:(e:unknown)=>void){
 const a=tx.objectStore('settings').get(CONTRACTS_KEY);a.onsuccess=()=>{try{if(a.result===undefined){done();return}const b=tx.objectStore('clients').getAll();b.onsuccess=()=>{try{readContractRegistry(a.result,{clients:b.result});done()}catch(e){fail(e)}}}catch(e){fail(e)}};
}
