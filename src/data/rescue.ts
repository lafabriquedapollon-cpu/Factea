import {INVOICE_REVISIONS_KEY} from './invoiceRevisionRepository.ts';
import {CONTRACTS_KEY} from './contractRegistry.ts';
import {COSTS_KEY} from './costRegistry.ts';
import {PROJECTS_KEY} from './projectRegistry.ts';
import {MODULE_SETTINGS_KEY} from './moduleSettings.ts';
import {parseBackup,databaseBackup,attachInvoiceRevisions} from './backup.ts';
import type {Backup} from './backup.ts';
import {BUSINESS_KEY} from './businessState.ts';
import {LEDGER_KEY} from './expenseLedger.ts';
import {STORE_KEYS} from './repository.ts';
import {RELEASE_DB,READY_KEY} from './release.ts';
/** Emergency export only. Never call Repository.open, create, upgrade, repair or write a database. */
export async function readRescueBackup():Promise<{backup:Backup;dbVersion:number}>{
 // Opening a missing name can initiate creation, even with an aborted upgrade.
 // Fail closed before opening; do not rely on rollback timing or deleteDatabase.
 if(typeof indexedDB.databases!=='function')throw Error('Vérification de présence de la base indisponible sur ce navigateur. Export de secours refusé.');
 const list=await indexedDB.databases(),entry=list.find(d=>d.name===RELEASE_DB);
 if(!entry)throw Error('Aucune base FACTEA de production présente sur cette origine.');
 if(entry.version!==3&&entry.version!==4&&entry.version!==5&&entry.version!==6&&entry.version!==7&&entry.version!==8&&entry.version!==9&&entry.version!==10&&entry.version!==11&&entry.version!==12&&entry.version!==13)throw Error('Schéma de secours incompatible. Aucune modification effectuée.');
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(RELEASE_DB);let cancelled=false;
  const stop=(e:unknown)=>{cancelled=true;reject(e)};
  let absentDuringOpen=false;
  req.onupgradeneeded=()=>{absentDuringOpen=true;req.transaction?.abort()};
  req.onblocked=()=>stop(Error('Base indisponible. Fermez les autres sessions et réessayez.'));
  req.onerror=()=>{if(!cancelled)stop(absentDuringOpen?Error('Aucune base FACTEA de production présente sur cette origine.'):req.error??Error('Lecture impossible.'))};
  req.onsuccess=()=>{const db=req.result;if(cancelled){db.close();return}db.onversionchange=()=>db.close();try{
   const dbVersion=db.version,names=Object.keys(STORE_KEYS) as (keyof typeof STORE_KEYS)[];
   if(![3,4,5,6,7,8,9,10,11,12,13].includes(dbVersion)||db.objectStoreNames.length!==names.length||names.some(n=>!db.objectStoreNames.contains(n)))throw Error('Schéma de secours incompatible. Aucune modification effectuée.');
   const tx=db.transaction(names,'readonly'),values:Record<string,unknown>={};
   tx.onabort=()=>{db.close();stop(tx.error??Error('Lecture de secours annulée.'))};
   tx.oncomplete=()=>{db.close();try{
    if(values.ready!==1||!values.company||typeof values.company!=='object')throw Error('Base non initialisée ou identité absente. Export de secours refusé.');
    const b=parseBackup(databaseBackup({version:values.contracts!==undefined?10:(values.business as {valuation?:unknown}|undefined)?.valuation!==undefined?9:values.costs!==undefined?8:values.projects!==undefined?7:values.modules!==undefined?6:values.business!==undefined?5:values.ledger!==undefined?4:3,...(values.contracts===undefined?{}:{contracts:values.contracts}),...(values.costs===undefined?{}:{costs:values.costs}),...(values.projects===undefined?{}:{projects:values.projects}),...(values.modules===undefined?{}:{modules:values.modules}),...(values.business===undefined?{}:{business:values.business}),...(values.ledger===undefined?{}:{ledger:values.ledger}),documents:values.documents,company:values.company,clients:values.clients,catalog:values.catalog,counters:values.counters,exportedAt:new Date().toISOString()} as Backup,dbVersion));
    if(dbVersion<12&&values.revisions!==undefined)throw Error('Registre de révisions inattendu');
    const backup=attachInvoiceRevisions(b,values.revisions);
    if(dbVersion===12&&backup.revisions?.histories.some(h=>h.entries.some(e=>'kind' in e)))throw Error('Présentation hors DB13');
    resolve({backup,dbVersion})
   }catch(e){stop(e)}};
   for(const n of names){const store=tx.objectStore(n);if(store.keyPath!==STORE_KEYS[n])throw Error('Clé de base non reconnue.');if(n==='settings'){for(const [key,label] of [[READY_KEY,'ready'],['company','company'],[LEDGER_KEY,'ledger'],[BUSINESS_KEY,'business'],[MODULE_SETTINGS_KEY,'modules'],[PROJECTS_KEY,'projects'],[COSTS_KEY,'costs'],[CONTRACTS_KEY,'contracts'],[INVOICE_REVISIONS_KEY,'revisions']]){const r=store.get(key);r.onsuccess=()=>{values[label]=r.result}}}else{const r=store.getAll();r.onsuccess=()=>{values[n]=r.result}}}
  }catch(e){db.close();stop(e)}};
 })
}
