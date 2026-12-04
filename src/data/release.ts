import {INVOICE_REVISIONS_KEY} from './invoiceRevisionRepository.ts';
import {CONTRACTS_KEY} from './contractRegistry.ts';
import {COSTS_KEY} from './costRegistry.ts';
import {PROJECTS_KEY} from './projectRegistry.ts';
import {MODULE_SETTINGS_KEY} from './moduleSettings.ts';
import {BUSINESS_KEY} from './businessState.ts';
import {LEDGER_KEY} from './expenseLedger.ts';

import {proformaCompany} from '../domain/proforma.ts';
import{parseBackup,assertFinancialAdmission,assertBackupWriteEnabled}from './backup.ts';
import type{Backup}from './backup.ts';
import{Repository}from './repository.ts';
export const RELEASE=import.meta.env.MODE==='release';
export const RELEASE_DB='facture-pwa-production-r9';
export const READY_KEY='release-r9-verified';
export const releaseRepo=new Repository(RELEASE_DB);
export async function releaseReady(repo=releaseRepo){return (await repo.get<number>('settings',READY_KEY))===1}
/** Initialize a separate database exactly once. All five stores plus the ready marker commit together. */
export async function initializeRelease(input:unknown,repo=releaseRepo){
 const b=parseBackup(input);assertBackupWriteEnabled(b);assertFinancialAdmission(b.documents);
 await repo.transaction<void>(['documents','settings','clients','catalog','counters'],'readwrite',(tx,set,fail)=>{
  const names=['documents','settings','clients','catalog','counters'] as const;
  let pending=names.length,occupied=false;
  for(const n of names){
   const r=tx.objectStore(n).count();
   r.onsuccess=()=>{
    if(r.result!==0)occupied=true;
    if(--pending!==0)return;
    try{
     if(occupied)throw Error('Base de destination non vide : reprise refusée, aucun écrasement.');
     for(const n of ['documents','clients','catalog','counters']as const)for(const x of b[n])tx.objectStore(n).add(x);
     tx.objectStore('settings').add(proformaCompany(b.company,b.documents),'company');
     if(b.ledger!==undefined)tx.objectStore('settings').add(b.ledger,LEDGER_KEY);if(b.business!==undefined)tx.objectStore('settings').add(b.business,BUSINESS_KEY);
     if(b.modules!==undefined)tx.objectStore('settings').add(b.modules,MODULE_SETTINGS_KEY);if(b.projects!==undefined)tx.objectStore('settings').add(b.projects,PROJECTS_KEY);if(b.costs!==undefined)tx.objectStore('settings').add(b.costs,COSTS_KEY);if(b.contracts!==undefined)tx.objectStore('settings').add(b.contracts,CONTRACTS_KEY);
     if(b.revisions!==undefined)tx.objectStore('settings').add(b.revisions,INVOICE_REVISIONS_KEY);
     tx.objectStore('settings').add(1,READY_KEY);
     set(undefined);
    }catch(e){fail(e)}
   };
  }
 });
}
export function backupSummary(b:Backup){return {documents:b.documents.length,clients:b.clients.length,catalog:b.catalog.length,counters:b.counters.map(c=>c.key+'='+c.last).join(' · ')}}
