import {SC_QA_MODE,SC_RELEASE_DB} from './simulationReleaseScope.ts';
import {DocumentVersionLabRepository} from './documentVersionRepository.ts';
import {DOCUMENT_VERSION_DB,DOCUMENT_VERSION_KEY,parseDocumentVersionInitializationBackup} from './documentVersionBackup.ts';
import type {UnifiedVersionRegistry} from '../domain/documentVersionRegistry.ts';
import {recordSnapshot} from './reviewedRecord.ts';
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
export const RELEASE_DB=SC_QA_MODE?SC_RELEASE_DB:'facture-pwa-production-r9';
export const READY_KEY='release-r9-verified';
export const releaseRepo=new Repository(RELEASE_DB);
export async function releaseReady(repo=releaseRepo){return (await repo.get<number>('settings',READY_KEY))===1}
/** Initialize a separate database exactly once. All five stores plus the ready marker commit together. */
export async function initializeRelease(input:unknown,repo=releaseRepo){
 return initializeSnapshot(parseBackup(input),repo);
}
/** Fresh isolated DB14 initialization; no existing business records or ready marker may be overwritten. */
export async function initializeDocumentVersionLab(input:unknown,repo:DocumentVersionLabRepository){
 if(RELEASE||!(repo instanceof DocumentVersionLabRepository)||!repo.name.startsWith('factea-docu-lab-'))throw Error('Initialisation isolée uniquement');
 const {base,versions}=parseDocumentVersionInitializationBackup(input);return initializeSnapshot(base,repo,versions);
}
export async function documentVersionLabReady(repo:DocumentVersionLabRepository){
 if(RELEASE||!(repo instanceof DocumentVersionLabRepository)||!repo.name.startsWith('factea-docu-lab-'))throw Error('Initialisation isolée uniquement');
 if(!await releaseReady(repo))return false;await repo.readVersions();return true;
}
async function initializeSnapshot(b:Backup,repo:Repository,versions?:UnifiedVersionRegistry){
 assertBackupWriteEnabled(b);assertFinancialAdmission(b.documents);
 await repo.transaction<void>(['documents','settings','clients','catalog','counters'],'readwrite',(tx,set,fail)=>{
  const names=['documents','settings','clients','catalog','counters'] as const;
  if(versions?tx.db.version!==DOCUMENT_VERSION_DB:tx.db.version>13){fail(Error('Schéma de reprise incompatible'));return}
  let pending=names.length+(versions?1:0),occupied=false;
  const finish=()=>{
    if(--pending!==0)return;
    try{
     if(occupied)throw Error('Base de destination non vide : reprise refusée, aucun écrasement.');
     for(const n of ['documents','clients','catalog','counters']as const)for(const x of b[n])tx.objectStore(n).add(x);
     tx.objectStore('settings').add(proformaCompany(b.company,b.documents),'company');
     if(b.ledger!==undefined)tx.objectStore('settings').add(b.ledger,LEDGER_KEY);if(b.business!==undefined)tx.objectStore('settings').add(b.business,BUSINESS_KEY);
     if(b.modules!==undefined)tx.objectStore('settings').add(b.modules,MODULE_SETTINGS_KEY);if(b.projects!==undefined)tx.objectStore('settings').add(b.projects,PROJECTS_KEY);if(b.costs!==undefined)tx.objectStore('settings').add(b.costs,COSTS_KEY);if(b.contracts!==undefined)tx.objectStore('settings').add(b.contracts,CONTRACTS_KEY);
     if(b.revisions!==undefined)tx.objectStore('settings').add(b.revisions,INVOICE_REVISIONS_KEY);
     if(versions)tx.objectStore('settings').put(versions,DOCUMENT_VERSION_KEY);
     tx.objectStore('settings').add(1,READY_KEY);
     set(undefined);
    }catch(e){fail(e)}
  };
  if(versions){const r=tx.objectStore('settings').get(DOCUMENT_VERSION_KEY);r.onsuccess=()=>{if(recordSnapshot(r.result)!==recordSnapshot({schema:1,native:[],continuations:[]}))occupied=true;finish()}}
  for(const n of names){const r=tx.objectStore(n).count();r.onsuccess=()=>{if(r.result!==(versions&&n==='settings'?1:0))occupied=true;finish()}}
 });
}
export function backupSummary(b:Backup){return {documents:b.documents.length,clients:b.clients.length,catalog:b.catalog.length,counters:b.counters.map(c=>c.key+'='+c.last).join(' · ')}}
