import {SC_RELEASE_DB,scRescueReleaseOrigin} from './simulationReleaseScope.ts';
// Compiled, isolated DB16 rescue reader. Deliberately no archiveRepository writer import.
import {scWire,type RawArchiveSnapshot} from './archiveReadSnapshot.ts';
import {STORE_KEYS} from './repository.ts';
import {archiveWireContent,sha256} from './archiveBackup.ts';
import {recordSnapshot} from './reviewedRecord.ts';
import {encryptSimulationBackup,decryptSimulationBackup,inspectEncryptedEnvelope} from './encryptedBackup.ts';
import type {SimulationBackupWire} from './simulationBackup.ts';
const keys={...STORE_KEYS,pdfArchives:null,smartCalculations:null};
const guard=()=>{
 if(scRescueReleaseOrigin())return;
 if(import.meta.env.DEV||import.meta.env.MODE!=='sc-rescue-qualification'||typeof location==='undefined'||!globalThis.isSecureContext||location.origin!=='http://127.0.0.1:4189'||import.meta.env.VITE_FACTEA_SC_QUAL_ORIGIN!==location.origin)throw Error('Secours SC qualification isolée requis');
};
const nameGuard=(name:string)=>{
 guard();if(scRescueReleaseOrigin()){if(name!==SC_RELEASE_DB)throw Error('Base secours non autorisée');return;}if(typeof name!=='string'||!/^factea-docu-lab-u3c-sc16-pwa-[a-zA-Z0-9-]{1,120}$/.test(name))throw Error('Base secours SC isolée requise');
};
async function readExisting(name:string):Promise<SimulationBackupWire>{
 nameGuard(name);
 if(typeof indexedDB.databases!=='function'||(await indexedDB.databases()).find(d=>d.name===name)?.version!==16)throw Error('Secours SC : base ou schéma incompatible');
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open(name);let refused=false;
  req.onupgradeneeded=()=>{refused=true;req.transaction?.abort();};
  req.onblocked=()=>{refused=true;reject(Error('Secours SC : base bloquée'));};
  req.onerror=()=>reject(req.error??Error('Secours SC : ouverture refusée'));
  req.onsuccess=()=>{const db=req.result;if(refused||db.version!==16){db.close();reject(Error('Secours SC : schéma modifié'));return}db.onversionchange=()=>db.close();resolve(db);};
 });
 try{
  const raw=await new Promise<RawArchiveSnapshot>((resolve,reject)=>{
   const tx=db.transaction(Array.from(db.objectStoreNames),'readonly'),raw:RawArchiveSnapshot={};let failure:unknown;
   tx.oncomplete=()=>resolve(raw);tx.onabort=()=>reject(failure??tx.error??Error('Secours SC : lecture annulée'));
   const fail=(e:unknown)=>{failure=e;try{tx.abort()}catch{}};
   try{
    if(db.version!==16||db.objectStoreNames.length!==Object.keys(keys).length||!Object.entries(keys).every(([k,v])=>db.objectStoreNames.contains(k)&&tx.objectStore(k).keyPath===v))throw Error('Secours SC : schéma invalide');
    for(const k of Array.from(db.objectStoreNames)){
     const s=tx.objectStore(k),a=s.getAllKeys(),b=s.getAll();let ids:IDBValidKey[]|undefined,values:unknown[]|undefined;
     const receive=()=>{if(!ids||!values)return;try{if(ids.length!==values.length)throw Error('Secours SC : lecture incohérente');raw[k]=ids.map((id,i)=>[id,values![i]]);}catch(e){fail(e)}};
     a.onsuccess=()=>{ids=a.result;receive()};b.onsuccess=()=>{values=b.result;receive()};
    }
   }catch(e){fail(e)}
  });
  return await scWire(raw);
 }finally{db.close()}
}
async function summary(w:SimulationBackupWire){
 const content=recordSnapshot({archive:archiveWireContent(w.archive),simulations:w.simulations}),s=w.simulations;
 return {schema:1,mode:'READ_ONLY_RESCUE',payloadVersion:w.version,contentSha256:await sha256(new TextEncoder().encode(content)),archives:w.archive.archives.length,simulations:s.simulations.length,validatedVersions:s.simulations.reduce((n,x)=>n+x.versions.length,0),receipts:{quote:s.quoteReceipts?.length??0,catalog:s.catalogReceipts?.length??0,cost:s.costReceipts?.length??0,project:s.projectReceipts?.length??0},writes:'DISABLED',sync:'DISABLED'} as const;
}
export async function inspectSimulationRescue(name:string){return summary(await readExisting(name));}
export async function exportEncryptedSimulationRescue(name:string,password:string){
 const wire=await readExisting(name),bytes=await encryptSimulationBackup(wire,password);
 return {bytes,summary:await summary(wire),envelope:inspectEncryptedEnvelope(bytes)};
}
// Verifies the complete authenticated V15, including archives, all versions and receipt references.
// No restoration, database connection or raw decrypted data returned.
export async function verifyEncryptedSimulationRescue(bytes:Uint8Array,password:string){
 guard();return summary(await decryptSimulationBackup(bytes,password));
}
