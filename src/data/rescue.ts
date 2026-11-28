import {parseBackup} from './backup.ts';
import type {Backup} from './backup.ts';
import {BUSINESS_KEY} from './businessState.ts';
import {LEDGER_KEY} from './expenseLedger.ts';
import {STORE_KEYS} from './repository.ts';
import {RELEASE_DB,READY_KEY} from './release.ts';
/** Emergency export only. Never call Repository.open, create, upgrade, repair or write a database. */
export function readRescueBackup():Promise<{backup:Backup;dbVersion:number}>{
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(RELEASE_DB);let cancelled=false;
  const stop=(e:unknown)=>{cancelled=true;reject(e)};
  req.onupgradeneeded=()=>{req.transaction?.abort();stop(Error('Aucune base FACTEA de production présente sur cette origine.'))};
  req.onblocked=()=>stop(Error('Base indisponible. Fermez les autres sessions et réessayez.'));
  req.onerror=()=>{if(!cancelled)stop(req.error??Error('Lecture impossible.'))};
  req.onsuccess=()=>{const db=req.result;if(cancelled){db.close();return}db.onversionchange=()=>db.close();try{
   const dbVersion=db.version,names=Object.keys(STORE_KEYS) as (keyof typeof STORE_KEYS)[];
   if(![3,4].includes(dbVersion)||db.objectStoreNames.length!==names.length||names.some(n=>!db.objectStoreNames.contains(n)))throw Error('Schéma de secours incompatible. Aucune modification effectuée.');
   const tx=db.transaction(names,'readonly'),values:Record<string,unknown>={};
   tx.onabort=()=>{db.close();stop(tx.error??Error('Lecture de secours annulée.'))};
   tx.oncomplete=()=>{db.close();try{
    if(values.ready!==1||!values.company||typeof values.company!=='object')throw Error('Base non initialisée ou identité absente. Export de secours refusé.');
    const b=parseBackup({version:values.business!==undefined?5:values.ledger!==undefined?4:3,...(values.business===undefined?{}:{business:values.business}),...(values.ledger===undefined?{}:{ledger:values.ledger}),documents:values.documents,company:values.company,clients:values.clients,catalog:values.catalog,counters:values.counters,exportedAt:new Date().toISOString()});
    resolve({backup:b,dbVersion})
   }catch(e){stop(e)}};
   for(const n of names){const store=tx.objectStore(n);if(store.keyPath!==STORE_KEYS[n])throw Error('Clé de base non reconnue.');if(n==='settings'){for(const [key,label] of [[READY_KEY,'ready'],['company','company'],[LEDGER_KEY,'ledger'],[BUSINESS_KEY,'business']]){const r=store.get(key);r.onsuccess=()=>{values[label]=r.result}}}else{const r=store.getAll();r.onsuccess=()=>{values[n]=r.result}}}
  }catch(e){db.close();stop(e)}};
 })
}
