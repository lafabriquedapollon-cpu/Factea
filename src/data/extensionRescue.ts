import {extensionLabTarget} from './extensionQualificationScope.ts';
import {scWire,type RawArchiveSnapshot} from './archiveReadSnapshot.ts';
import {parseExtensionBackup} from './extensionBackup.ts';
import {encryptExtensionBackup,decryptExtensionBackup} from './encryptedBackup.ts';
import {sameV16} from './osCopyUi.ts';
import {recordSnapshot} from './reviewedRecord.ts';
const keys:Record<string,string|null>={documents:'id',settings:null,counters:'key',clients:'id',catalog:'id',pdfArchives:null,smartCalculations:null,osReminders:null,osCustomFields:null};
/** Independent compiled rescue: no writer, no upgrade, no implicit creation. */
export async function readExtensionRescue(name:string){
 if(!extensionLabTarget(name,true)||typeof indexedDB.databases!=='function'||!(await indexedDB.databases()).some(d=>d.name===name&&d.version===18))throw Error('Secours DB18 non autorisé ou base incompatible');
 const db=await new Promise<IDBDatabase>((ok,bad)=>{const r=indexedDB.open(name);let stopped=false;r.onblocked=()=>{stopped=true;bad(Error('Base bloquée'))};r.onupgradeneeded=()=>r.transaction?.abort();r.onerror=()=>bad(r.error);r.onsuccess=()=>{const db=r.result;if(stopped||db.version!==18){db.close();bad(Error('Version incompatible'));return}db.onversionchange=()=>db.close();ok(db)}});
 let raw:RawArchiveSnapshot;
 try{raw=await new Promise((ok,bad)=>{if(db.objectStoreNames.length!==Object.keys(keys).length||Object.keys(keys).some(n=>!db.objectStoreNames.contains(n)))throw Error('Schéma DB18 invalide');
 const tx=db.transaction(Object.keys(keys),'readonly'),rows:RawArchiveSnapshot={};tx.onabort=()=>bad(tx.error??Error('Lecture annulée'));tx.oncomplete=()=>{if(Object.keys(rows).length!==Object.keys(keys).length)bad(Error('Lecture incomplète'));else ok(rows)};
 for(const [n,k] of Object.entries(keys)){const s=tx.objectStore(n);if(s.keyPath!==k||s.autoIncrement||s.indexNames.length){tx.abort();return}const a=s.getAllKeys(),b=s.getAll();let left=2;const done=()=>{if(--left)return;if(a.result.length!==b.result.length){tx.abort();return}rows[n]=a.result.map((key,i)=>[key,b.result[i]])};a.onsuccess=done;b.onsuccess=done}
 })}finally{db.close()}
 for(const n of ['osReminders','osCustomFields'])if(raw[n].length!==1||raw[n][0][0]!=='registry-v1')throw Error('Registre invalide');
 return parseExtensionBackup({version:17,core:{version:16,core:await scWire(raw),reminders:raw.osReminders[0][1]},custom:raw.osCustomFields[0][1]});
}
export async function exportVerifiedExtensionRescue(name:string,password:string){
 const w=await readExtensionRescue(name),bytes=await encryptExtensionBackup(w,password),actual=await decryptExtensionBackup(bytes,password);
 if(!sameV16(w.core,actual.core)||recordSnapshot(w.custom)!==recordSnapshot(actual.custom))throw Error('Copie V17 différente');
 return bytes;
}
