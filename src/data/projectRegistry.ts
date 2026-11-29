import type {Repository} from './repository.ts';
import type {Client,CommercialDocument} from '../domain/types.ts';
import {emptyProjects,parseProjectState,applyProjectCommand} from '../domain/projects.ts';
import type {ProjectState,ProjectCommand,ProjectReferences} from '../domain/projects.ts';
export const PROJECTS_KEY='r19-projects-v1';
export type ProjectRegistry={version:1;revision:number;enabled:boolean;state:ProjectState};
export type RegistryCommand={kind:'ENABLE';enabled:boolean}|{kind:'PROJECT';command:ProjectCommand};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:readonly string[])=>Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function readProjectRegistry(raw:unknown,refs:ProjectReferences):ProjectRegistry{
 if(raw===undefined)return {version:1,revision:0,enabled:false,state:emptyProjects()};
 if(!obj(raw)||!exact(raw,['version','revision','enabled','state'])||raw.version!==1||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||raw.revision<0||typeof raw.enabled!=='boolean')throw Error('Registre dossiers invalide.');
 const state=parseProjectState(raw.state,refs);if(state.revision>raw.revision)throw Error('Révision dossiers incohérente.');
 return {version:1,revision:raw.revision,enabled:raw.enabled,state};
}
export type ProjectWorkspaceSnapshot={registry:ProjectRegistry;clients:Client[];documents:CommercialDocument[]};
function snapshot(tx:IDBTransaction,done:(raw:unknown,refs:{clients:Client[];documents:CommercialDocument[]})=>void,fail:(e:unknown)=>void){
 const a=tx.objectStore('settings').get(PROJECTS_KEY),b=tx.objectStore('clients').getAll(),c=tx.objectStore('documents').getAll();let n=3;
 const finish=()=>{if(--n)return;try{done(a.result,{clients:b.result,documents:c.result})}catch(e){fail(e)}};
 a.onsuccess=finish;b.onsuccess=finish;c.onsuccess=finish;
}
export function readProjectWorkspace(repo:Repository):Promise<ProjectWorkspaceSnapshot>{return repo.transaction(['settings','clients','documents'],'readonly',(tx,set,fail)=>snapshot(tx,(raw,refs)=>set({registry:readProjectRegistry(raw,refs),...refs}),fail))}
export function readProjects(repo:Repository):Promise<ProjectRegistry>{
 return repo.transaction(['settings','clients','documents'],'readonly',(tx,set,fail)=>snapshot(tx,(raw,refs)=>set(readProjectRegistry(raw,refs)),fail));
}
export function mutateProjects(repo:Repository,expected:number,command:RegistryCommand):Promise<ProjectRegistry>{
 return repo.transaction(['settings','clients','documents'],'readwrite',(tx,set,fail)=>snapshot(tx,(raw,refs)=>{
  const current=readProjectRegistry(raw,refs);
  if(expected!==current.revision)throw Error('Dossiers modifiés : actualisez.');
  if(!obj(command))throw Error('Commande dossier invalide.');
  let next=current;
  if(command.kind==='ENABLE'&&exact(command,['kind','enabled'])&&typeof command.enabled==='boolean'){if(current.enabled!==command.enabled)next={...current,enabled:command.enabled};}
  else if(command.kind==='PROJECT'&&exact(command,['kind','command'])){if(!current.enabled)throw Error('Module désactivé : réactivez-le.');const state=applyProjectCommand(current.state,current.state.revision,command.command,refs,new Date().toISOString());if(state.revision!==current.state.revision)next={...current,state};}
  else throw Error('Commande dossier invalide.');
  if(next!==current){if(current.revision===Number.MAX_SAFE_INTEGER)throw Error('Révision dossiers invalide.');next={...next,revision:current.revision+1};tx.objectStore('settings').put(next,PROJECTS_KEY);}
  set(next);
 },fail));
}
type ReferenceMutation={store:'clients';remove:string}|{store:'documents';remove:string}|{store:'clients';put:Client}|{store:'documents';put:CommercialDocument};
/** Shared integrity guard, inside the same write transaction as the prospective reference mutation. OFF does not relax this guard. */
export function guardProjectReference(tx:IDBTransaction,change:ReferenceMutation,write:()=>void,fail:(e:unknown)=>void){
 const r=tx.objectStore('settings').get(PROJECTS_KEY);
 r.onsuccess=()=>{try{
  if(r.result===undefined){write();return}
  const raw=r.result,a=tx.objectStore('clients').getAll(),b=tx.objectStore('documents').getAll();let n=2;
  const finish=()=>{if(--n)return;try{
   const clients=a.result as Client[],documents=b.result as CommercialDocument[];
   readProjectRegistry(raw,{clients,documents});
   const nextClients=change.store==='clients'?('remove' in change?clients.filter(x=>x.id!==change.remove):[...clients.filter(x=>x.id!==change.put.id),change.put]):clients;
   const nextDocuments=change.store==='documents'?('remove' in change?documents.filter(x=>x.id!==change.remove):[...documents.filter(x=>x.id!==change.put.id),change.put]):documents;
   readProjectRegistry(raw,{clients:nextClients,documents:nextDocuments});write();
  }catch(e){fail(e)}};
  a.onsuccess=finish;b.onsuccess=finish;
 }catch(e){fail(e)}};
}

/** Legacy copies cannot erase projects; explicit newer registries cannot erase or reassign existing dossiers. */
export function restoredProjects(current:unknown,incoming:unknown,currentRefs:ProjectReferences,nextRefs:ProjectReferences):ProjectRegistry|undefined{
 const old=current===undefined?undefined:readProjectRegistry(current,currentRefs);
 if(incoming===undefined)return old===undefined?undefined:readProjectRegistry(old,nextRefs);
 const next=readProjectRegistry(incoming,nextRefs);
 if(old){
  if(next.revision<old.revision||next.state.revision<old.state.revision||(next.revision===old.revision&&JSON.stringify(next)!==JSON.stringify(old))||(next.state.revision===old.state.revision&&JSON.stringify(next.state)!==JSON.stringify(old.state)))throw Error('Restauration refusée : registre dossiers ancien ou en conflit.');
  for(const p of old.state.projects){const found=next.state.projects.find(x=>x.id===p.id);if(!found||found.clientId!==p.clientId||found.createdAt!==p.createdAt)throw Error('Restauration refusée : dossier existant absent ou réattribué.');}
 }
 return next;
}
