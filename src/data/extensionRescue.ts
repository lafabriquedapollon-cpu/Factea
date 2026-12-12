import {companyDatabase,COMPANY_DB_PREFIX,isCompanyId,assertCompanyBinding} from '../domain/osCompanyCatalog.ts';
import {parseCompanyBackup} from './companyBackup.ts';
import {encryptCompanyBackup,decryptCompanyBackup} from './encryptedBackup.ts';
import {extensionLabTarget} from './extensionQualificationScope.ts';
import {scWire,type RawArchiveSnapshot} from './archiveReadSnapshot.ts';
import {parseExtensionBackup} from './extensionBackup.ts';
import {encryptExtensionBackup,decryptExtensionBackup} from './encryptedBackup.ts';
import {sameV16} from './osCopyUi.ts';
import {recordSnapshot} from './reviewedRecord.ts';
const keys:Record<string,string|null>={documents:'id',settings:null,counters:'key',clients:'id',catalog:'id',pdfArchives:null,smartCalculations:null,osReminders:null,osCustomFields:null};
/** Independent compiled rescue: no writer, no upgrade, no implicit creation. */
async function readRescueRaw(name:string,binding?:string){
 const schema={...keys,...(binding?{osCompanyBinding:null}:{})};
 if(binding)assertCompanyBinding(binding,name.startsWith(COMPANY_DB_PREFIX)?name.slice(COMPANY_DB_PREFIX.length):null);else if(name.startsWith(COMPANY_DB_PREFIX))throw Error('Secours V18 requis');
 if(!extensionLabTarget(name,true)||typeof indexedDB.databases!=='function'||!(await indexedDB.databases()).some(d=>d.name===name&&d.version===18))throw Error('Secours DB18 non autorisé ou base incompatible');
 const db=await new Promise<IDBDatabase>((ok,bad)=>{const r=indexedDB.open(name);let stopped=false;r.onblocked=()=>{stopped=true;bad(Error('Base bloquée'))};r.onupgradeneeded=()=>r.transaction?.abort();r.onerror=()=>bad(r.error);r.onsuccess=()=>{const db=r.result;if(stopped||db.version!==18){db.close();bad(Error('Version incompatible'));return}db.onversionchange=()=>db.close();ok(db)}});
 let raw:RawArchiveSnapshot;
 try{raw=await new Promise((ok,bad)=>{if(db.objectStoreNames.length!==Object.keys(schema).length||Object.keys(schema).some(n=>!db.objectStoreNames.contains(n)))throw Error('Schéma DB18 invalide');
 const tx=db.transaction(Object.keys(schema),'readonly'),rows:RawArchiveSnapshot={};tx.onabort=()=>bad(tx.error??Error('Lecture annulée'));tx.oncomplete=()=>{if(Object.keys(rows).length!==Object.keys(schema).length)bad(Error('Lecture incomplète'));else ok(rows)};
 for(const [n,k] of Object.entries(schema)){const s=tx.objectStore(n);if(s.keyPath!==k||s.autoIncrement||s.indexNames.length){tx.abort();return}const a=s.getAllKeys(),b=s.getAll();let left=2;const done=()=>{if(--left)return;if(a.result.length!==b.result.length){tx.abort();return}rows[n]=a.result.map((key,i)=>[key,b.result[i]])};a.onsuccess=done;b.onsuccess=done}
 })}finally{db.close()}
 if(binding){if(raw.osCompanyBinding.length!==1||raw.osCompanyBinding[0][0]!=='identity-v1')throw Error('Marqueur société invalide');assertCompanyBinding(binding,raw.osCompanyBinding[0][1])}
 for(const n of ['osReminders','osCustomFields'])if(raw[n].length!==1||raw[n][0][0]!=='registry-v1')throw Error('Registre invalide');
 return parseExtensionBackup({version:17,core:{version:16,core:await scWire(raw),reminders:raw.osReminders[0][1]},custom:raw.osCustomFields[0][1]});
}
export async function readExtensionRescue(name:string){return readRescueRaw(name)}
export async function exportVerifiedExtensionRescue(name:string,password:string){
 const w=await readExtensionRescue(name),bytes=await encryptExtensionBackup(w,password),actual=await decryptExtensionBackup(bytes,password);
 if(!sameV16(w.core,actual.core)||recordSnapshot(w.custom)!==recordSnapshot(actual.custom))throw Error('Copie V17 différente');
 return bytes;
}

/** Independent of the catalog: only discover canonical names, never auto-open or create. */
export async function listCompanyRescueCandidates(){
 if(!extensionLabTarget('factea-docu-lab-os18-source',true)||typeof indexedDB.databases!=='function')throw Error('Secours société laboratoire requis');
 return (await indexedDB.databases()).filter(d=>d.version===18&&typeof d.name==='string'&&d.name.startsWith(COMPANY_DB_PREFIX)&&isCompanyId(d.name.slice(COMPANY_DB_PREFIX.length))).map(d=>d.name!.slice(COMPANY_DB_PREFIX.length)).sort();
}
export async function readCompanyRescue(id:string,ack:unknown){
 if(ack!==true)throw Error('Choix de société explicite requis');
 return parseCompanyBackup({version:18,companyId:id,core:await readRescueRaw(companyDatabase(id),id)});
}
export async function exportVerifiedCompanyRescue(id:string,pass:string,ack:unknown){
 const w=await readCompanyRescue(id,ack),bytes=await encryptCompanyBackup(w,pass),actual=await decryptCompanyBackup(bytes,pass);
 assertCompanyBinding(w.companyId,actual.companyId);
 if(!sameV16(w.core.core,actual.core.core)||recordSnapshot(w.core.custom)!==recordSnapshot(actual.core.custom))throw Error('Copie V18 différente');return bytes;
}
