import {COMPANY_CATALOG_DB,COMPANY_DB_PREFIX,emptyCompanyCatalog,parseCompanyCatalog,applyCompanyCommand,type CompanyCatalog,type CompanyCommand} from '../domain/osCompanyCatalog.ts';
import {extensionLabTarget} from './extensionQualificationScope.ts';
const STORE='catalog',KEY='registry-v1';
const guard=()=>{if(!extensionLabTarget('factea-docu-lab-os18-source')||typeof indexedDB.databases!=='function')throw Error('Catalogue société laboratoire uniquement')};
async function open(create:boolean):Promise<IDBDatabase|null>{
 guard();const found=(await indexedDB.databases()).find(d=>d.name===COMPANY_CATALOG_DB);
 if(!found&&!create)return null;if(found&&found.version!==1)throw Error('Version catalogue incompatible');
 return new Promise((ok,bad)=>{const req=create?indexedDB.open(COMPANY_CATALOG_DB,1):indexedDB.open(COMPANY_CATALOG_DB);let stopped=false;req.onblocked=()=>{stopped=true;bad(Error('Catalogue bloqué'))};req.onerror=()=>bad(req.error);req.onupgradeneeded=e=>{if(stopped||!create||e.oldVersion!==0){req.transaction!.abort();return}req.result.createObjectStore(STORE).add(emptyCompanyCatalog(),KEY)};req.onsuccess=()=>{const db=req.result;if(stopped||db.version!==1||db.objectStoreNames.length!==1||!db.objectStoreNames.contains(STORE)){db.close();bad(Error('Schéma catalogue invalide'));return}db.onversionchange=()=>db.close();ok(db)}});
}
async function transact(command?:CompanyCommand,expected?:number,ack?:unknown,at?:string):Promise<CompanyCatalog>{
 const db=await open(!!command);if(!db)return emptyCompanyCatalog();
 try{return await new Promise((ok,bad)=>{const tx=db.transaction(STORE,command?'readwrite':'readonly'),store=tx.objectStore(STORE);let result:CompanyCatalog,cause:unknown;const fail=(e:unknown)=>{cause=e;try{tx.abort()}catch{}};tx.oncomplete=()=>ok(result);tx.onabort=()=>bad(cause??tx.error??Error('Catalogue annulé'));
 if(store.keyPath!==null||store.autoIncrement||store.indexNames.length){fail(Error('Schéma catalogue invalide'));return}
 const keys=store.getAllKeys(),values=store.getAll();let left=2;const finish=()=>{if(--left)return;try{if(keys.result.length!==1||keys.result[0]!==KEY||values.result.length!==1)throw Error('Registre catalogue invalide');const current=parseCompanyCatalog(values.result[0]);result=command?applyCompanyCommand(current,expected!,command,ack,at!):current;if(command)store.put(result,KEY)}catch(e){fail(e)}};keys.onsuccess=finish;values.onsuccess=finish;
 })}finally{db.close()}
}
export const readLocalCompanyCatalogLab=()=>transact();
/** Internal catalog writer. Callers must verify destination binding/content before MARK_READY. */
export async function mutateCompanyCatalogLab(expected:number,command:CompanyCommand,ack:unknown,at:string){guard();if(ack!==true)throw Error('Confirmation requise');const owned=structuredClone(command);if(owned.kind==='RESERVE'&&owned.origin==='LEGACY_DEVICE'&&(await indexedDB.databases()).some(d=>d.name?.startsWith(COMPANY_DB_PREFIX)))throw Error('Partitions existantes : récupérer les copies V18 avant toute adoption historique');return transact(owned,expected,ack,at)}
