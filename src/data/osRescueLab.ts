import {osCompiledRescueTarget} from './osQualificationScope.ts';
// Read-only DB17 lab reader. No import of the archive writer, no upgrade or mutation.
import {scWire,type RawArchiveSnapshot} from './archiveReadSnapshot.ts';
import {parseOsBackup} from './osBackup.ts';
const keys:Record<string,string|null>={documents:'id',settings:null,counters:'key',clients:'id',catalog:'id',pdfArchives:null,smartCalculations:null,osReminders:null};
export async function readOsRescueLab(name:string){
 if(!osCompiledRescueTarget(name)&&(!import.meta.env.DEV||globalThis.location?.origin!=='http://127.0.0.1:4194'||!globalThis.isSecureContext||!/^factea-docu-lab-u3c-sc16-os04-[a-z0-9-]{1,80}$/.test(name)))throw Error('Secours OS isolé requis');
 if(typeof indexedDB.databases!=='function'||!(await indexedDB.databases()).some(d=>d.name===name&&d.version===17))throw Error('Base OS absente ou incompatible');
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open(name);let stopped=false;
  r.onblocked=()=>{stopped=true;reject(Error('Base bloquée'))};r.onupgradeneeded=()=>r.transaction?.abort();r.onerror=()=>reject(r.error);
  r.onsuccess=()=>{const db=r.result;if(stopped||db.version!==17){db.close();reject(Error('Version OS incompatible'));return}db.onversionchange=()=>db.close();resolve(db)}
 });
 let raw:RawArchiveSnapshot;
 try{
  raw=await new Promise<RawArchiveSnapshot>((resolve,reject)=>{
   if(db.objectStoreNames.length!==Object.keys(keys).length||Object.keys(keys).some(n=>!db.objectStoreNames.contains(n)))throw Error('Schéma OS incompatible');
   const tx=db.transaction(Object.keys(keys),'readonly'),rows:RawArchiveSnapshot={};
   tx.onabort=()=>reject(tx.error??Error('Lecture annulée'));
   tx.oncomplete=()=>{if(Object.keys(rows).length!==Object.keys(keys).length)reject(Error('Lecture incomplète'));else resolve(rows)};
   for(const [n,k] of Object.entries(keys)){
    const s=tx.objectStore(n);if(s.keyPath!==k){tx.abort();return}
    const a=s.getAllKeys(),b=s.getAll();let remaining=2;
    const finish=()=>{if(--remaining)return;if(a.result.length!==b.result.length){tx.abort();return}rows[n]=a.result.map((key,i)=>[key,b.result[i]])};
    a.onsuccess=finish;b.onsuccess=finish;
   }
  })
 }finally{db.close()}
 if(raw.osReminders.length!==1||raw.osReminders[0][0]!=='registry-v1')throw Error('Registre OS invalide');
 return parseOsBackup({version:16,core:await scWire(raw),reminders:raw.osReminders[0][1]});
}
