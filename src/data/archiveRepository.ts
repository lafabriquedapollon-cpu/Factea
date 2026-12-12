import {companyWorkspaceFence} from './companyWorkspaceFence.ts';
import {companyDatabase,COMPANY_DB_PREFIX,assertCompanyBinding,assertCompanySelection,selectLocalCompany,type CompanySelection} from '../domain/osCompanyCatalog.ts';
import {readLocalCompanyCatalogLab,mutateCompanyCatalogLab} from './companyCatalogLab.ts';
import {parseCompanyBackup,bindLegacyCompanyBackup,admitCompanyBackup} from './companyBackup.ts';
import {parseReminderRegistry} from '../domain/osReminderRegistry.ts';
import {parseCustomRegistry,admitCustomRestore} from '../domain/osCustomRegistry.ts';
import {extensionLabTarget} from './extensionQualificationScope.ts';
import {validateOsSnapshotParts,assertOsSnapshotBudget} from './osValidatedSnapshot.ts';
import {OS_QUAL_MODE,OS_RESCUE_QUAL_MODE,osCompiledTarget} from './osQualificationScope.ts';
import {SC_RELEASE_MODE,scReleaseTarget} from './simulationReleaseScope.ts';
import {baseOf,rowsOf,readWire,scWire,type RawArchiveSnapshot} from './archiveReadSnapshot.ts';
import {archiveTarget,archiveReleaseTarget,assertArchiveWriter} from './archiveCandidate.ts';
import {projectLegacyDocumentTimelines} from '../domain/documentVersionCompatibility.ts';
import type {ViewableVersion} from '../domain/versionPdf.ts';
import {assertVersionSource} from '../domain/documentVersionCompatibility.ts';
import type {Counter,Client,CommercialDocument,CatalogItem} from '../domain/types.ts';
import {newDocument,validateDocument,localDate} from '../domain/documents.ts';
import {planQuoteTransfer,confirmQuotePreview,planCatalogTransfer,confirmCatalogPreview,planCostTransfer,confirmCostPreview,planProjectTransfer,confirmProjectPreview} from '../domain/smartCalculator/transferPlan.ts';
import {canonical} from '../domain/smartCalculator/models.ts';
import {norm} from './memory.ts';
import {mergeUnifiedVersionRegistries} from '../domain/documentVersionRegistry.ts';
import {mergeInvoiceRevisionRegistries} from '../domain/invoiceRevisionRegistry.ts';
import {DocumentVersionLabRepository} from './documentVersionRepository.ts';
import type {UnifiedDocumentBackup} from './documentVersionBackup.ts';
import {STORE_KEYS} from './repository.ts';
import {RELEASE,READY_KEY,initializeDocumentVersionLab} from './release.ts';
import {DOCUMENT_VERSION_KEY,documentVersionBackupWire,parseDocumentVersionBackup,parseDocumentVersionInitializationBackup} from './documentVersionBackup.ts';
import {INVOICE_REVISIONS_KEY} from './invoiceRevisionRepository.ts';
import {CONTRACTS_KEY} from './contractRegistry.ts';
import {COSTS_KEY,costReferences,readCostRegistry,mutateCosts,type CostWorkspace} from './costRegistry.ts';
import {applyCostCommand,type CostRate} from '../domain/costHistory.ts';
import {PROJECTS_KEY,readProjectRegistry,mutateProjects,type ProjectWorkspaceSnapshot} from './projectRegistry.ts';
import {applyProjectCommand,type ProjectCommand} from '../domain/projects.ts';
import {MODULE_SETTINGS_KEY} from './moduleSettings.ts';
import {BUSINESS_KEY,storedBusinessState,type StockValueWorkspace} from './businessState.ts';
import {planStockContext,confirmStockContext} from './simulationStockContext.ts';
import {reconciliationPlan} from './simulationReconciliation.ts';
import {reviewPortableImport,confirmPortablePreview,readNativeSnapshot} from '../domain/smartCalculator/portable.ts';
import {parseSimulationDraft} from '../domain/smartCalculator/registry.ts';
import {readSimulationXlsx} from './simulationXlsxFile.ts';
import {LEDGER_KEY,storedLedger} from './expenseLedger.ts';
import {parseBackup,revisionBackupWire,databaseBackup,attachInvoiceRevisions,assertFinancialAdmission,assertBackupWriteEnabled,exportUnifiedBackup,reviewUnifiedBackupRestore,restoreUnifiedBackup} from './backup.ts';
import type {Backup} from './backup.ts';
import {recordSnapshot} from './reviewedRecord.ts';
import {archiveId,archiveEntries,archiveMeta,sha256,archiveBackupWire,createPdfArchive,parseArchiveBackup,assertArchiveBudget,ARCHIVE_WIRE_LIMIT,archiveWireContent,archiveContentMismatchSections} from './archiveBackup.ts';
import type {PdfArchive,ArchiveBackupWire} from './archiveBackup.ts';
import {versionPdfPlan} from '../domain/versionPdf.ts';
import {emptySimulationRegistry,parseSimulationRegistry,mutateSimulationRegistry,mergeSimulationRegistries,appendQuoteReceipt,quoteDocumentId,appendCatalogReceipt,catalogItemId,appendCostReceipt,appendProjectReceipt,type SimulationRegistry,type QuoteReceipt,type CatalogReceipt,type CostReceipt,type ProjectReceipt} from '../domain/smartCalculator/registry.ts';
import {parseSimulationBackup,assertSimulationBackupBudget,assertCombinedSimulationBudget,type SimulationBackupWire} from './simulationBackup.ts';
const SC_STORE='smartCalculations',SC_KEY='registry-v1';
const STORE='pdfArchives',INDEX='pdf-archive-index-v1';
type Raw=RawArchiveSnapshot;
const assert=(condition:unknown,message:string)=>{if(!condition)throw Error(message)};
const activeReleaseStages=new Set<string>();
const guard=(name:string)=>assert(!RELEASE&&!OS_RESCUE_QUAL_MODE&&(OS_QUAL_MODE?(osCompiledTarget(name)||activeReleaseStages.has(name)):SC_RELEASE_MODE?(scReleaseTarget(name)||activeReleaseStages.has(name)):(name.startsWith('factea-docu-lab-u3c-')||archiveTarget(name))),'Base archive isolée requise');
const same=(a:unknown,b:unknown)=>recordSnapshot(a)===recordSnapshot(b);
const existing=async(name:string,version:number)=>{guard(name);assert(typeof indexedDB.databases==='function','Présence base non vérifiable');const entry=(await indexedDB.databases()).find(d=>d.name===name);assert(entry?.version===version,'Base ou schéma archive incompatible')};
const validateSchema=(tx:IDBTransaction,version:number)=>{const keys:Record<string,string|null>={...STORE_KEYS,...(version>=15?{[STORE]:null}:{}),...(version===16?{[SC_STORE]:null}:{})};assert(tx.db.version===version&&tx.db.objectStoreNames.length===Object.keys(keys).length&&Object.entries(keys).every(([n,k])=>tx.db.objectStoreNames.contains(n)&&tx.objectStore(n).keyPath===k),'Schéma archive invalide')};
const collect=(tx:IDBTransaction,finish:(raw:Raw)=>void,fail:(e:unknown)=>void)=>{
 const names=Array.from(tx.objectStoreNames),raw:Raw={};let pending=names.length;
 for(const name of names){const s=tx.objectStore(name),a=s.getAllKeys(),b=s.getAll();let keys:IDBValidKey[]|undefined,values:unknown[]|undefined;const receive=()=>{if(!keys||!values)return;try{assert(keys.length===values.length,'Lecture incohérente');raw[name]=keys.map((k,i)=>[k,values![i]]);if(--pending===0)finish(raw)}catch(e){fail(e)}};a.onsuccess=()=>{keys=a.result;receive()};b.onsuccess=()=>{values=b.result;receive()}}
};
const open=async(name:string,version:number)=>{await existing(name,version);return new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(name);let stopped=false;r.onblocked=()=>{stopped=true;reject(Error('Base bloquée'))};r.onupgradeneeded=()=>r.transaction?.abort();r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;if(stopped||db.version!==version){db.close();reject(Error('Schéma modifié'));return}db.onversionchange=()=>db.close();resolve(db)}})};
async function transact<T>(name:string,version:number,mode:IDBTransactionMode,fn:(tx:IDBTransaction,raw:Raw,set:(v:T)=>void,fail:(e:unknown)=>void)=>void){
 const db=await open(name,version);
 try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction(Array.from(db.objectStoreNames),mode);let value:T,cause:unknown;const fail=(e:unknown)=>{cause=e;try{tx.abort()}catch{}};tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(cause??tx.error??Error('Transaction archive annulée'));try{validateSchema(tx,version);collect(tx,raw=>fn(tx,raw,v=>value=v,fail),fail)}catch(e){fail(e)}})}finally{db.close()}
}
const readRaw=(name:string,version:number)=>transact<Raw>(name,version,'readonly',(_tx,raw,set)=>set(raw));
function rawSame(a:Raw,b:Raw){
 const {[STORE]:ar,...aa}=a,{[STORE]:br,...bb}=b;
 if(!same(aa,bb)||!!ar!==!!br)return false;if(!ar||!br)return true;
 if(ar.length!==br.length)return false;
 return ar.every(([k,v],i)=>{const x=v as PdfArchive,y=br[i][1] as PdfArchive;return k===br[i][0]&&same(archiveMeta(x),archiveMeta(y))&&x.bytes.length===y.bytes.length&&x.bytes.every((byte,j)=>byte===y.bytes[j])})
}
/** Candidate only. Explicit upgrade of an initialized synthetic DB14. No application activation. */
export async function migrateArchiveLab(name:string){
 assertArchiveWriter(name);assert(!archiveReleaseTarget(name),'Migration revue obligatoire');
 return migrateArchiveWithBaseline(name,await readRaw(name,14));
}
async function migrateArchiveWithBaseline(name:string,baseline:Raw){
 await archiveBackupWire(baseOf(baseline),[]);
 assert(!Object.fromEntries(baseline.settings)[INDEX],'Index prématuré');
 await new Promise<void>((resolve,reject)=>{const r=indexedDB.open(name,15);let stopped=false,cause:unknown;r.onblocked=()=>{stopped=true;reject(Error('Migration archive bloquée'))};r.onerror=()=>reject(cause??r.error);r.onupgradeneeded=e=>{const tx=r.transaction!;const fail=(error:unknown)=>{cause=error;tx.abort()};try{assert(!stopped&&e.oldVersion===14,'Migration archive incompatible');collect(tx,raw=>{assert(rawSame(raw,baseline),'Base modifiée depuis la revue');r.result.createObjectStore(STORE);tx.objectStore('settings').add([],INDEX)},fail)}catch(e){fail(e)}};r.onsuccess=()=>{r.result.close();resolve()}})
}
/** Reviewed staged migration for the isolated candidate, with authenticated backup
 * and a full raw snapshot CAS in each versionchange transaction. Not release activation. */
type MigrationReview={version:13|14;token:string};
function withDocumentRegistry(raw:Raw):Raw{
 assert(!raw.settings.some(([k])=>k===DOCUMENT_VERSION_KEY||k===INDEX),'Registre prématuré');
 return {...raw,settings:[...raw.settings,[DOCUMENT_VERSION_KEY,{schema:1,native:[],continuations:[]}] as [IDBValidKey,unknown]].sort(([a],[b])=>String(a)<String(b)?-1:String(a)>String(b)?1:0)};
}
async function migrationInspection(name:string){
 guard(name);assert(typeof indexedDB.databases==='function','Présence base non vérifiable');
 const version=(await indexedDB.databases()).find(d=>d.name===name)?.version;
 assert(version===13||version===14,'Schéma de migration incompatible');
 const v=version as 13|14,raw=await readRaw(name,v);
 assert(!raw.settings.some(([k])=>k===INDEX),'Index prématuré');
 const normalized=v===13?withDocumentRegistry(raw):raw,base=baseOf(normalized);
 assertBackupWriteEnabled(base.base);assertFinancialAdmission(base.base.documents);
 const wire=await archiveBackupWire(base,[]);
 const token=await sha256(new TextEncoder().encode(recordSnapshot([name,v,raw])));
 return {version:v,raw,normalized,wire,token,backup:v===13?revisionBackupWire(base.base):documentVersionBackupWire(base.base,base.versions)};
}
export async function reviewArchiveMigrationLab(name:string){
 const {version,token,backup}=await migrationInspection(name);return {version,token,backup};
}
async function upgradeReviewed13(name:string,raw:Raw,normalized:Raw){
 await new Promise<void>((resolve,reject)=>{
  const req=indexedDB.open(name,14);let stopped=false,cause:unknown,upgraded=false;
  req.onblocked=()=>{stopped=true;reject(Error('Migration documentaire bloquée'))};
  req.onerror=()=>reject(cause??req.error);
  req.onupgradeneeded=e=>{
   const tx=req.transaction!,fail=(error:unknown)=>{cause=error;tx.abort()};
   try{
    assert(!stopped&&e.oldVersion===13,'Migration documentaire incompatible');
    validateSchema(tx,14);
    collect(tx,actual=>{
     assert(rawSame(actual,raw),'Base modifiée depuis la revue');
     tx.objectStore('settings').add(Object.fromEntries(normalized.settings)[DOCUMENT_VERSION_KEY],DOCUMENT_VERSION_KEY);
     upgraded=true;
    },fail);
   }catch(e){fail(e)}
  };
  req.onsuccess=()=>{req.result.close();if(stopped||!upgraded)reject(Error('Migration documentaire concurrente'));else resolve()};
 });
}
/** The caller must reselect the saved encrypted file. Decryption is local; no secrets retained.
 * An interrupted stage 14 requires a new review and a V13 backup. */
export async function executeReviewedArchiveMigrationLab(name:string,review:MigrationReview,bytes:Uint8Array,password:string){
 assertArchiveWriter(name);
 const {version,token}=structuredClone(review),owned=new Uint8Array(bytes);
 const inspected=await migrationInspection(name);
 assert(version===inspected.version&&token===inspected.token,'Base modifiée depuis la revue');
 const {decryptArchiveImport}=await import('./encryptedBackup.ts'),rawBackup=await decryptArchiveImport(owned,password);
 assert((rawBackup as {version?:unknown})?.version===(inspected.backup as {version?:unknown}).version,'Version de sauvegarde incompatible');
 const imported=parseDocumentVersionInitializationBackup(rawBackup);
 const importedWire=await archiveBackupWire(imported,[]);
 const incomingContent=archiveWireContent(importedWire),reviewedContent=archiveWireContent(inspected.wire);
 if(incomingContent!==reviewedContent){
  const sections=archiveContentMismatchSections(incomingContent,reviewedContent);
  throw Error('Sauvegarde différente de la base revue. Rubriques différentes : '+sections.join(', ')+'. Aucune migration effectuée. Actualisez la revue et sélectionnez la nouvelle copie.');
 }
 if(version===13)await upgradeReviewed13(name,inspected.raw,inspected.normalized);
 // CAS again within the DB15 versionchange, even if another tab changed DB14.
 await migrateArchiveWithBaseline(name,inspected.normalized);
 const ready=await exportArchiveLab(name);
 assert(archiveWireContent(ready)===archiveWireContent(inspected.wire),'Migration à vérifier : état différent');
 return ready;
}
/** Read-only coherent full backup; never creates a missing database. */
export async function exportArchiveLab(name:string){return readWire(await readRaw(name,15))}
/** Store the exact renderer output only for a reviewed full snapshot; legacy is never archived retroactively.
 * No archive UI or DB15 business writer is enabled in this lot. */
export function archiveLabVersion(name:string,id:string,version:number,reviewedEntry:string,reviewedSource:string){return archiveVersionFor(name,15,id,version,reviewedEntry,reviewedSource);}
export function archiveSimulationVersion(name:string,id:string,version:number,reviewedEntry:string,reviewedSource:string){scGuard(name);return archiveVersionFor(name,16,id,version,reviewedEntry,reviewedSource);}
async function archiveVersionFor(name:string,schema:15|16|17,id:string,version:number,reviewedEntry:string,reviewedSource:string){
 assertArchiveWriter(name);
 const raw=schema===17?await scScopedRead(name,17):await readRaw(name,schema),sc=schema>=16?await scWire(raw):null,wire=sc?sc.archive:await readWire(raw),validated=await parseArchiveBackup(wire),base=validated.base;
 const key=archiveId(id,version),entry=archiveEntries(base).find(x=>x.id===key)?.entry,current=base.base.documents.find(d=>d.id===id);
 if(!entry||!current)throw Error('Snapshot complet absent');
 assert(recordSnapshot(entry)===reviewedEntry&&recordSnapshot(current)===reviewedSource,'Version ou document modifié');
 const old=validated.archives.find(r=>r.id===key);if(old)return old;
 assert(current.status!=='CANCELLED','Document annulé : aucune nouvelle archive');
 const plan=versionPdfPlan(entry,current,base.base.company),{renderPdf}=await import('../pdf/render.ts');
 const bytes=new Uint8Array(renderPdf(plan.doc,plan.issuer,plan.theme,plan.options,undefined,plan.unified).pdf.output('arraybuffer'));
 const row=await createPdfArchive(entry,bytes),next=await archiveBackupWire(base,[...validated.archives,row]);
 if(sc){if(schema===17){const {parseOsBackup}=await import('./osBackup.ts');const os=await osLabWire(raw);await parseOsBackup({...os,core:{...sc,archive:next}})}else assertSimulationBackupBudget({...sc,archive:next});}
 await archiveScopedTransaction<void>(name,schema,'readwrite',(tx,actual,set,fail)=>{try{assert(rawSame(actual,raw),'Base modifiée depuis la revue');tx.objectStore(STORE).add(row,key);tx.objectStore('settings').put(next.index,INDEX);set(undefined)}catch(e){fail(e)}});
 return row
}

type ArchiveInput={base:UnifiedDocumentBackup;archives:PdfArchive[]};
async function admit(input:unknown,fresh=false):Promise<ArchiveInput>{
 const owned=structuredClone(input);
 if((owned as {version?:unknown}|null)?.version===14){
  const parsed=await parseArchiveBackup(owned);
  if(fresh)parseDocumentVersionInitializationBackup((owned as ArchiveBackupWire).base);
  return parsed
 }
 if(owned&&typeof owned==='object'&&(Object.hasOwn(owned,'archives')||Object.hasOwn(owned,'index')))throw Error('Archives hors enveloppe V14');
 return {base:fresh?parseDocumentVersionInitializationBackup(owned):parseDocumentVersionBackup(owned),archives:[]}
}
const wireOf=(b:UnifiedDocumentBackup)=>documentVersionBackupWire(b.base,b.versions);
async function stage(base:UnifiedDocumentBackup,incoming?:UnifiedDocumentBackup){
 // The existing DB14 admission/restore machinery is the sole business-data planner.
 // A private synthetic temporary DB is discarded before any destination commit.
 const name='factea-docu-lab-u3c-stage-'+crypto.randomUUID();
 if(SC_RELEASE_MODE)assert(scReleaseTarget('facture-pwa-production-r9'),'Origine SC commerciale non autorisée');
 assert(!(await indexedDB.databases()).some(d=>d.name===name),'Base temporaire déjà présente');
 activeReleaseStages.add(name);
 try{
  guard(name);const repo=new DocumentVersionLabRepository(name);
  await initializeDocumentVersionLab(wireOf(base),repo);
  if(incoming){const current=await exportUnifiedBackup(repo),review=reviewUnifiedBackupRestore(current,incoming);if(!review.ok)throw Error(review.reason);await restoreUnifiedBackup(repo,incoming,current)}
  return await readRaw(name,14)
 }finally{try{await new Promise<void>((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Nettoyage base temporaire bloqué'))})}finally{activeReleaseStages.delete(name)}}
}
function writeCore(tx:IDBTransaction,raw:Raw,replace:boolean){
 for(const [name,keyPath] of Object.entries(STORE_KEYS)){const s=tx.objectStore(name);if(replace)s.clear();for(const [key,value] of raw[name]){if(keyPath===null)s.add(value,key);else s.add(value)}}
}
function identicalArchive(a:PdfArchive,b:PdfArchive){
 return same(archiveMeta(a),archiveMeta(b))&&a.bytes.byteLength===b.bytes.byteLength&&a.bytes.every((v,i)=>v===b.bytes[i])
}
async function planMerge(raw:Raw,input:ArchiveInput){
 const local=await parseArchiveBackup(await readWire(raw)),staged=await stage(local.base,input.base),map=new Map(local.archives.map(r=>[r.id,r]));
 for(const row of input.archives){const old=map.get(row.id);assert(!old||identicalArchive(old,row),'Archives divergentes : restauration refusée');if(!old)map.set(row.id,row)}
 const rows=[...map.values()],next=await archiveBackupWire(baseOf(staged),rows);
 return {staged,next,rows,added:rows.filter(r=>!local.archives.some(a=>a.id===r.id))}
}
/** Preview uses the same business planner as commit; the reviewed wire is a CAS token, not authority. */
export async function reviewArchiveLabRestore(name:string,input:unknown){
 const raw=await readRaw(name,15),expected=await readWire(raw),incoming=await admit(input),plan=await planMerge(raw,incoming);
 return {expected,next:plan.next,retained:expected.archives.length,added:plan.added.length,businessReview:reviewUnifiedBackupRestore((await parseArchiveBackup(expected)).base,incoming.base)}
}
/** All core stores and new archive/index records commit together; existing PDF bytes are never rewritten. */
export async function restoreArchiveLab(name:string,input:unknown,expected:unknown,injectAbortForLab=false){
 assertArchiveWriter(name);assert(!archiveReleaseTarget(name)||!injectAbortForLab,'Injection interdite en release');
 const owned=structuredClone(input),reviewed=structuredClone(expected),raw=await readRaw(name,15);
 const actual=await readWire(raw);await parseArchiveBackup(reviewed);assert(archiveWireContent(actual)===archiveWireContent(reviewed as ArchiveBackupWire),'Données locales modifiées depuis la revue');
 const plan=await planMerge(raw,await admit(owned));
 await transact<void>(name,15,'readwrite',(tx,current,set,fail)=>{try{
  assert(rawSame(raw,current),'Données locales modifiées depuis la revue');
  writeCore(tx,plan.staged,true);const archives=tx.objectStore(STORE);for(const row of plan.added)archives.add(row,row.id);
  tx.objectStore('settings').add(plan.next.index,INDEX);
  if(injectAbortForLab)throw Error('Annulation de test archive');set(undefined)
 }catch(e){fail(e)}});
 return plan.next
}
/** Fresh recovery creates all six stores, ready marker, index and PDF bytes in one target versionchange transaction. */
export async function initializeArchiveLab(input:unknown,name:string,injectAbortForLab=false){
 assertArchiveWriter(name);assert(!archiveReleaseTarget(name)||!injectAbortForLab,'Injection interdite en release');
 guard(name);assert(typeof indexedDB.databases==='function','Présence base non vérifiable');assert(!(await indexedDB.databases()).some(d=>d.name===name),'Base de destination déjà présente');
 const incoming=await admit(input,true),staged=await stage(incoming.base),next=await archiveBackupWire(baseOf(staged),incoming.archives);
 await new Promise<void>((resolve,reject)=>{
  const r=indexedDB.open(name,15);let stopped=false,created=false,cause:unknown;
  r.onblocked=()=>{stopped=true;reject(Error('Initialisation archive bloquée'))};r.onerror=()=>reject(cause??r.error);
  r.onupgradeneeded=e=>{const tx=r.transaction!;try{
   assert(!stopped&&e.oldVersion===0,'Base de destination déjà présente');
   for(const [n,k] of Object.entries(STORE_KEYS))r.result.createObjectStore(n,k?{keyPath:k}:undefined);
   r.result.createObjectStore(STORE);writeCore(tx,staged,false);
   for(const row of incoming.archives)tx.objectStore(STORE).add(row,row.id);
   tx.objectStore('settings').add(next.index,INDEX);
   if(injectAbortForLab)throw Error('Annulation de test initialisation');created=true
  }catch(e){cause=e;tx.abort()}};
  r.onsuccess=()=>{r.result.close();if(!created||stopped)reject(Error('Base de destination déjà présente'));else resolve()}
 });
 return next
}

/** DB15 candidate adapter: existing business commands, one guarded six-store transaction.
 * Hash verification is asynchronous before write; a full CAS binds it to the transaction.
 * The postcondition is synchronous, with exact bytes comparison and wire-budget check.
 */
export function archiveBusinessTransaction<T>(name:string,mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void,limit=ARCHIVE_WIRE_LIMIT):Promise<T>{return guardedBusinessTransaction(name,15,mode,fn,limit);}
type QuoteTransition={baseline:Raw;next:SimulationRegistry;document:CommercialDocument;injectAbort:boolean};
type CatalogTransition={baseline:Raw;next:SimulationRegistry;item:CatalogItem;injectAbort:boolean};
type CostTransition={baseline:Raw;next:SimulationRegistry;rate:Omit<CostRate,'recordedAt'>;workspace:CostWorkspace;createdAt:string;injectAbort:boolean};
type ProjectTransition={baseline:Raw;next:SimulationRegistry;projectCommand:Extract<ProjectCommand,{kind:'CREATE'}>;workspace:ProjectWorkspaceSnapshot;createdAt:string;injectAbort:boolean};
type TransferTransition=QuoteTransition|CatalogTransition|CostTransition|ProjectTransition;
async function guardedBusinessTransaction<T>(name:string,version:15|16|17,mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void,limit:number,quote?:TransferTransition):Promise<T>{
 assertArchiveWriter(name);
 const raw=version===17?await osLabRead(name):await readRaw(name,version),os=version===17?await validateOsSnapshot(raw):null,wire=os?{index:os.index}:await readWire(raw),before=os?.base??baseOf(raw),sc=os?os.simulations:version>=16?(await scWire(raw)).simulations:null;
 const budgetLimit=limit-extensionOverhead(raw)-(os?new TextEncoder().encode(JSON.stringify({version:16,core:null,reminders:os.reminders})).length-4:0);
 if(os)osLabGuard(name);
 assert(Number.isSafeInteger(limit)&&limit>0&&limit<=ARCHIVE_WIRE_LIMIT,'Limite archive invalide');
 if(quote){if(version===17)osLabGuard(name);else scGuard(name);assert(version>=16&&mode==='readwrite'&&rawSame(raw,quote.baseline),'Revue devis obsolète');}
 const transactGuarded=(callback:(tx:IDBTransaction,current:Raw,set:(v:T)=>void,fail:(e:unknown)=>void)=>void)=>version===17?osLabTransaction<T>(name,mode,callback):transact<T>(name,version,mode,callback);
 return transactGuarded((tx,current,set,fail)=>{
  assert(rawSame(current,raw),'Données locales modifiées depuis la revue');
  let submitted=false,stopped=false,turns=0;
  // Internal callbacks must complete within the active IDB request chain. Keep a
  // bounded sentinel alive until submission, so forgotten completion cannot commit.
  const stop=(e:unknown)=>{stopped=true;fail(e)};
  const watch=()=>{if(submitted||stopped)return;if(++turns>128){stop(Error('Commande métier sans validation finale'));return}const r=tx.objectStore('settings').get(READY_KEY);r.onsuccess=()=>{try{watch()}catch(e){stop(e)}}};
  fn(tx,value=>{
   if(stopped)return;
   if(submitted){stop(Error('Transaction métier terminée plusieurs fois'));return}
   submitted=true;
   if(mode==='readonly'){set(value);return}
   collect(tx,after=>{
    const rows=rowsOf(after),old=rowsOf(raw);
    assert(rows.length===old.length&&rows.every((r,i)=>r.id===old[i].id&&identicalArchive(r,old[i])),'Archives immuables : modification interdite');
    assert(same(Object.fromEntries(after.settings)[INDEX],wire.index),'Index archive immuable');
    const next=baseOf(after);
    if(os)assert(same(after[OS_STORE],raw[OS_STORE]),'Registre rappels immuable via commande métier');
    assertFinancialAdmission(next.base.documents);
    const currentDocs=new Map(next.base.documents.map(d=>[d.id,d]));
    for(const oldDoc of before.base.documents){if(oldDoc.status==='DRAFT')continue;const d=currentDocs.get(oldDoc.id);if(!d)throw Error('Document définitif supprimé');if(!same(oldDoc,d)){assert(oldDoc.status!=='CANCELLED','Document annulé immuable');assertVersionSource(oldDoc,d)}}
    const counters=new Map(after.counters.map(([k,v])=>[k,(v as Counter).last]));
    for(const [key,value] of raw.counters){const prior=(value as Counter).last,nextValue=counters.get(key);assert(typeof nextValue==='number'&&nextValue>=prior,'Compteur réservé diminué ou supprimé')}
    const revisions=mergeInvoiceRevisionRegistries(before.base.revisions,next.base.revisions,before.base.documents,next.base.documents,next.base.documents);
    assert(same(revisions,next.base.revisions??{schema:1,histories:[]} )||(!before.base.revisions&&!next.base.revisions),'Historique legacy tronqué');
    const versions=mergeUnifiedVersionRegistries(before.versions,next.versions,before.base.documents,before.base.revisions,next.base.documents,next.base.revisions,next.base.documents,next.base.revisions);
    assert(same(versions,next.versions),'Historique documentaire tronqué');
    for(const d of next.base.documents){const prior=before.base.documents.find(x=>x.id===d.id);if(d.status!=='DRAFT'&&(!prior||prior.status==='DRAFT'))assert(next.versions.native.some(c=>c.documentId===d.id),'Finalisation sans version originale interdite')}
    if(sc){assert(same(after[SC_STORE],raw[SC_STORE]),'Registre SC immuable via commande métier');
     if(quote){
      const sort=([a]:[IDBValidKey,unknown],[b]:[IDBValidKey,unknown])=>String(a)<String(b)?-1:String(a)>String(b)?1:0;
      let expected:Raw;
      if('document' in quote){
       expected={...raw,documents:[...raw.documents,[quote.document.id,quote.document] as [IDBValidKey,unknown]].sort(sort)};
      }else if('item' in quote){
       const actual=after.catalog.find(([key])=>key===quote.item.id)?.[1] as CatalogItem|undefined;
       const at=actual?.updatedAt;
       assert(typeof at==='string'&&Number.isFinite(Date.parse(at))&&new Date(at).toISOString()===at&&at>=quote.item.createdAt,'Horodatage article invalide');
       expected={...raw,catalog:[...raw.catalog,[quote.item.id,{...quote.item,updatedAt:at}] as [IDBValidKey,unknown]].sort(sort)};
      }else if('rate' in quote){
       const old=quote.workspace.registry,actual=Object.fromEntries(after.settings)[COSTS_KEY] as typeof old;
       const at=actual?.history?.rates.at(-1)?.recordedAt;
       assert(typeof at==='string'&&Number.isFinite(Date.parse(at))&&new Date(at).toISOString()===at&&at>=quote.createdAt&&at.slice(0,10)===quote.rate.effectiveDate,'Horodatage cout invalide');
       const history=applyCostCommand(old.history,old.history.revision,{kind:'ADD_RATE',rate:quote.rate},quote.workspace.refs.costRefs,at!);
       const costs=readCostRegistry({...old,revision:old.revision+1,history},quote.workspace.refs);
       expected={...raw,settings:raw.settings.map(([key,v])=>[key,key===COSTS_KEY?costs:v] as [IDBValidKey,unknown])};
      }else{
       const old=quote.workspace.registry,actual=Object.fromEntries(after.settings)[PROJECTS_KEY] as typeof old;
       const at=actual?.state?.projects.find(p=>p.id===quote.projectCommand.id)?.createdAt;
       assert(typeof at==='string'&&Number.isFinite(Date.parse(at))&&new Date(at).toISOString()===at&&at>=quote.createdAt,'Horodatage dossier invalide');
       const refs={clients:quote.workspace.clients,documents:quote.workspace.documents},state=applyProjectCommand(old.state,old.state.revision,quote.projectCommand,refs,at!);
       const projects=readProjectRegistry({...old,revision:old.revision+1,state},refs);
       expected={...raw,settings:raw.settings.map(([key,v])=>[key,key===PROJECTS_KEY?projects:v] as [IDBValidKey,unknown])};
      }
      assert(rawSame(after,expected),'Transfert SC: delta métier inattendu');
      assertCombinedSimulationBudget(next,rows,quote.next,budgetLimit);
      tx.objectStore(SC_STORE).put(quote.next,SC_KEY);
      if(quote.injectAbort)throw Error('Annulation transfert devis SC');
     }else assertCombinedSimulationBudget(next,rows,sc,budgetLimit);
    }else assertArchiveBudget(next,rows,limit);set(value);
   },stop)
  },stop);
  if(!submitted&&!stopped)watch();
 })
}
export async function openArchiveLab(name:string){assertArchiveWriter(name);return open(name,15)}

/** Read a reviewed native archive, without creating or regenerating anything. */
export function readArchiveLabVersion(name:string,id:string,version:number,reviewedEntry:string,reviewedSource:string){return readArchiveVersionFor(name,15,id,version,reviewedEntry,reviewedSource);}
export function readSimulationArchiveVersion(name:string,id:string,version:number,reviewedEntry:string,reviewedSource:string){scGuard(name);return readArchiveVersionFor(name,16,id,version,reviewedEntry,reviewedSource);}
async function readArchiveVersionFor(name:string,schema:15|16|17,id:string,version:number,reviewedEntry:string,reviewedSource:string){
 const raw=schema===17?await osLabRead(name):await readRaw(name,schema),validated=schema===17?await validateOsSnapshot(raw):await parseArchiveBackup(schema>=16?(await scWire(raw)).archive:await readWire(raw)),key=archiveId(id,version);
 const entry=archiveEntries(validated.base).find(x=>x.id===key)?.entry,current=validated.base.base.documents.find(d=>d.id===id);
 assert(entry&&current&&recordSnapshot(entry)===reviewedEntry&&recordSnapshot(current)===reviewedSource,'Version ou document modifié');
 return validated.archives.find(r=>r.id===key)??null
}

/** No open or creation for a missing target. Existing invalid/old schemas fail closed. */
export async function archiveLabReady(name:string){
 guard(name);assert(typeof indexedDB.databases==='function','Présence base non vérifiable');
 const entry=(await indexedDB.databases()).find(d=>d.name===name);
 if(!entry)return false;
 assert(entry.version===15,'Schéma archive incompatible');
 await exportArchiveLab(name);return true
}
/** Review the original input with explicit counters, no writes or DB creation. */
export async function previewArchiveInitialization(input:unknown){
 const result=await admit(input,true);
 assertBackupWriteEnabled(result.base.base);assertFinancialAdmission(result.base.base.documents);
 await archiveBackupWire(result.base,result.archives);
 return result
}

/** Re-read the durable source and verified archive immediately before explicit diffusion.
 * Not a guarantee against a subsequent cancellation after this read or OS handoff.
 */
export function authorizeArchiveDiffusion(name:string,id:string,reviewed:ViewableVersion,reviewedSource:string,sha:string|null){return authorizeArchiveDiffusionFor(name,15,id,reviewed,reviewedSource,sha);}
export function authorizeSimulationArchiveDiffusion(name:string,id:string,reviewed:ViewableVersion,reviewedSource:string,sha:string|null){scGuard(name);return authorizeArchiveDiffusionFor(name,16,id,reviewed,reviewedSource,sha);}
async function authorizeArchiveDiffusionFor(name:string,schema:15|16|17,id:string,reviewed:ViewableVersion,reviewedSource:string,sha:string|null){
 const raw=schema===17?await osLabRead(name):await readRaw(name,schema),validated=schema===17?await validateOsSnapshot(raw):await parseArchiveBackup(schema>=16?(await scWire(raw)).archive:await readWire(raw)),base=validated.base;
 const current=base.base.documents.find(d=>d.id===id);
 if(!current||current.status==='CANCELLED'||recordSnapshot(current)!==reviewedSource)throw Error('Document modifié ou annulé : rouvrez les versions');
 const legacy='provenance' in reviewed;
 const entry=legacy
  ? (!base.versions.native.some(c=>c.documentId===id)?projectLegacyDocumentTimelines(base.base.documents,base.base.revisions).find(t=>t.documentId===id)?.versions.find(v=>v.version===reviewed.version):undefined)
  : archiveEntries(base).find(x=>x.id===archiveId(id,reviewed.version))?.entry;
 if(!entry||recordSnapshot(entry)!==recordSnapshot(reviewed)||!versionPdfPlan(entry,current,base.base.company).shareAllowed)throw Error('Version non diffusable : rouvrez les versions');
 if(!legacy){const row=validated.archives.find(r=>r.id===archiveId(id,reviewed.version));if(!row||!sha||row.sha!==sha)throw Error('Archive modifiée ou absente : rouvrez les versions')}
 else if(sha!==null)throw Error('Provenance incohérente');
}

// SC-L10A DB16 successor rehearsal only. No existing application writer or deployed origin.
export function scQualificationOrigin(){
 return import.meta.env.MODE==='sc-qualification'&&typeof location!=='undefined'&&globalThis.isSecureContext===true&&location.origin==='http://127.0.0.1:4189'&&import.meta.env.VITE_FACTEA_SC_QUAL_ORIGIN===location.origin;
}
function scGuard(name:string){
 if(OS_QUAL_MODE){assert(osCompiledTarget(name),'Origine OS17 qualification non autorisée');return}
 if(SC_RELEASE_MODE){assert(scReleaseTarget(name),'Origine SC commerciale non autorisée');return;}
 const modeAllowed=import.meta.env.DEV||(scQualificationOrigin()&&name.startsWith('factea-docu-lab-u3c-sc16-pwa-'));
 assert(modeAllowed&&!RELEASE&&name.startsWith('factea-docu-lab-u3c-sc16-')&&typeof location!=='undefined'&&globalThis.isSecureContext&&['127.0.0.1','localhost','[::1]'].includes(location.hostname),'SC qualification isolée requise');
}
const migrationToken=(name:string,wire:ArchiveBackupWire)=>sha256(new TextEncoder().encode(recordSnapshot([name,archiveWireContent(wire)])));
export async function reviewSimulationMigration(name:string){
 scGuard(name);const raw=await readRaw(name,15),archive=await readWire(raw);
 return {version:15 as const,token:await migrationToken(name,archive),archive};
}
export async function migrateSimulationLab(name:string,review:{version:number;token:string},bytes:Uint8Array,password:string,injectAbort=false){
 scGuard(name);const raw=await readRaw(name,15),archive=await readWire(raw);
 assert(review.version===15&&review.token===await migrationToken(name,archive),'Revue SC obsolète');
 const {decryptArchiveImport}=await import('./encryptedBackup.ts'),input=await decryptArchiveImport(bytes,password);
 await parseArchiveBackup(input);assert(archiveWireContent(input as ArchiveBackupWire)===archiveWireContent(archive),'Sauvegarde DB15 différente');
 const next=await parseSimulationBackup({version:15,archive,simulations:emptySimulationRegistry()});
 await new Promise<void>((resolve,reject)=>{
  const req=indexedDB.open(name,16);let stopped=false,cause:unknown,changed=false;
  req.onblocked=()=>{stopped=true;reject(Error('Migration SC bloquée'));};req.onerror=()=>reject(cause??req.error);
  req.onupgradeneeded=e=>{const tx=req.transaction!,fail=(error:unknown)=>{cause=error;tx.abort();};try{
   assert(!stopped&&e.oldVersion===15,'Migration SC incompatible');
   collect(tx,current=>{assert(rawSame(current,raw),'Base modifiée depuis la revue SC');req.result.createObjectStore(SC_STORE).add(next.simulations,SC_KEY);if(injectAbort)throw Error('Annulation SC');changed=true;},fail);
  }catch(error){fail(error);}};
  req.onsuccess=()=>{req.result.close();if(!changed||stopped)reject(Error('Migration SC concurrente'));else resolve();};
 });
 return exportSimulationLab(name);
}
// Export/rescue are strictly read-only; never initialize a missing DB.
export async function exportSimulationLab(name:string){scGuard(name);return scWire(await readRaw(name,16));}
async function mutateSimulationLabFor(schema:16|17,name:string,expected:number,command:unknown,limit=ARCHIVE_WIRE_LIMIT,injectAbort=false){
 scScopedGuard(name,schema);const owned=structuredClone(command),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 const next=mutateSimulationRegistry(wire.simulations,expected,owned);await assertScopedSimulationBudget(raw,wire,next,limit,schema);
 await scScopedTransaction<void>(name,schema,'readwrite',(tx,current,set,fail)=>{try{
  assert(rawSame(current,raw),'Données locales modifiées depuis la revue SC');tx.objectStore(SC_STORE).put(next,SC_KEY);
  if(injectAbort)throw Error('Annulation SC');set(undefined);
 }catch(e){fail(e);}});
 return next;
}
// Fresh full recovery, with validated archive and simulation data written in one versionchange.
export async function initializeSimulationLab(name:string,input:unknown,injectAbort=false){
 scGuard(name);assert(!(await indexedDB.databases()).some(d=>d.name===name),'Base de destination déjà présente');
 const wire=await parseSimulationBackup(input),parsed=await parseArchiveBackup(wire.archive);
 const incoming=await admit(wire.archive,true),staged=await stage(incoming.base),archive=await archiveBackupWire(baseOf(staged),parsed.archives);
 assert(archiveWireContent(archive)===archiveWireContent(wire.archive),'Restauration SC différente');
 const next=await parseSimulationBackup({...wire,archive});
 await new Promise<void>((resolve,reject)=>{
  const req=indexedDB.open(name,16);let stopped=false,cause:unknown,created=false;
  req.onblocked=()=>{stopped=true;reject(Error('Initialisation SC bloquée'));};req.onerror=()=>reject(cause??req.error);
  req.onupgradeneeded=e=>{const tx=req.transaction!;try{
   assert(!stopped&&e.oldVersion===0,'Base de destination déjà présente');
   for(const [n,k] of Object.entries(STORE_KEYS))req.result.createObjectStore(n,k?{keyPath:k}:undefined);
   req.result.createObjectStore(STORE);req.result.createObjectStore(SC_STORE);writeCore(tx,staged,false);
   for(const row of parsed.archives)tx.objectStore(STORE).add(row,row.id);
   tx.objectStore('settings').add(archive.index,INDEX);tx.objectStore(SC_STORE).add(next.simulations,SC_KEY);
   if(injectAbort)throw Error('Annulation SC');created=true;
  }catch(e){cause=e;tx.abort();}};
  req.onsuccess=()=>{req.result.close();if(!created||stopped)reject(Error('Base de destination déjà présente'));else resolve();};
 });
 return exportSimulationLab(name);
}

// DB16 existing-target restore: existing business planner, SC conservative merge, one CAS commit.
function simulationContent(w:SimulationBackupWire){return recordSnapshot({archive:archiveWireContent(w.archive),simulations:w.simulations});}
async function planSimulationRestore(raw:Raw,input:unknown){
 const local=await scWire(raw),incoming=await parseSimulationBackup(input),plan=await planMerge(raw,await admit(incoming.archive));
 const simulations=mergeSimulationRegistries(local.simulations,incoming.simulations);
 const next=await parseSimulationBackup({version:15,archive:plan.next,simulations});
 return {local,next,plan,incoming};
}
const simulationRestoreToken=(wire:SimulationBackupWire)=>sha256(new TextEncoder().encode(simulationContent(wire)));
export async function reviewSimulationRestore(name:string,input:unknown){
 scGuard(name);const {local,next,incoming}=await planSimulationRestore(await readRaw(name,16),structuredClone(input));return {destination:name,expected:local,next,incomingToken:await simulationRestoreToken(incoming)};
}
export async function restoreSimulationLab(name:string,input:unknown,review:{destination:string;expected:unknown;next:unknown;incomingToken:string},injectAbort=false){
 scGuard(name);const owned=structuredClone(input),r=structuredClone(review),reviewed=await parseSimulationBackup(r.expected),reviewedNext=await parseSimulationBackup(r.next),raw=await readRaw(name,16),{local,next,plan,incoming}=await planSimulationRestore(raw,owned);
 assert(r.destination===name,'Destination de restauration différente');
 assert(simulationContent(local)===simulationContent(reviewed),'Données locales modifiées depuis la revue SC');
 assert(await simulationRestoreToken(incoming)===r.incomingToken,'Sauvegarde entrante modifiée depuis la revue SC');
 assert(simulationContent(next)===simulationContent(reviewedNext),'Plan de restauration modifié depuis la revue SC');
 await transact<void>(name,16,'readwrite',(tx,current,set,fail)=>{try{
  assert(rawSame(raw,current),'Données locales modifiées depuis la revue SC');
  writeCore(tx,plan.staged,true);for(const row of plan.added)tx.objectStore(STORE).add(row,row.id);
  tx.objectStore('settings').add(next.archive.index,INDEX);tx.objectStore(SC_STORE).put(next.simulations,SC_KEY);
  if(injectAbort)throw Error('Annulation restauration SC');set(undefined);
 }catch(e){fail(e);}});
 return next;
}
export function openSimulationLab(name:string){scGuard(name);return open(name,16);}
export function simulationBusinessTransaction<T>(name:string,mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void,limit=ARCHIVE_WIRE_LIMIT):Promise<T>{scGuard(name);return guardedBusinessTransaction(name,16,mode,fn,limit);}

// L10B: quote creation uses the existing repository saveDraft and all its graph guards.
// Receipt is inserted only by the private exact-delta transaction after the business callback.
type QuoteReview={destination:string;plan:ReturnType<typeof planQuoteTransfer>;client:Client;createdAt:string;document:CommercialDocument};
function quoteReviewFrom(name:string,raw:Raw,registry:SimulationRegistry,id:unknown,revision:unknown,request:unknown,createdAt:string):QuoteReview{
 const plan=planQuoteTransfer(registry,id,revision,request),base=baseOf(raw).base,client=base.clients.find(c=>c.id===plan.target.clientId);
 if(!client||(client.company.trim()||client.name.trim())!==plan.target.clientName)throw Error('Client du devis modifié ou absent');
 if(typeof createdAt!=='string'||!Number.isFinite(Date.parse(createdAt))||new Date(createdAt).toISOString()!==createdAt)throw Error('Date de revue invalide');
 const documentId=quoteDocumentId(plan.operationId);
 assert(!base.documents.some(d=>d.id===documentId)&&![...(registry.quoteReceipts??[]),...(registry.catalogReceipts??[]),...(registry.costReceipts??[]),...(registry.projectReceipts??[])].some(r=>r.operationId===plan.operationId),'Identité transfert déjà utilisée');
 const document:CommercialDocument={...newDocument('DEVIS',0,'',new Date(createdAt),()=>documentId),date:createdAt.slice(0,10),client:plan.target.clientName,clientId:client.id,clientAddress:client.address,clientIce:client.ice,clientIfNumber:client.ifNumber,object:plan.target.object,
  lines:plan.lines.map(l=>({id:documentId+'-'+l.sourceLine,designation:l.designation,unit:l.unit,quantity:Number(l.quantity),unitPriceHT:Number(l.unitPriceHT),vatRate:Number(l.vatPercent),discountPercent:0}))};
 assert(validateDocument(document).length===0,'Devis issu de SC invalide');
 return {destination:name,plan,client,createdAt,document};
}
async function reviewSimulationQuoteFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown){
 scScopedGuard(name,schema);const raw=await scScopedRead(name,schema),wire=await scWire(raw);
 return quoteReviewFrom(name,raw,wire.simulations,id,revision,structuredClone(request),new Date().toISOString());
}
async function createSimulationQuoteFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown,review:QuoteReview,acknowledged:unknown,limit=ARCHIVE_WIRE_LIMIT,injectAbort=false){
 scScopedGuard(name,schema);assert(acknowledged===true,'Validation transfert explicite requise');
 const owned=structuredClone(request),r=structuredClone(review),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 const op=r.plan.operationId,reviewSha256=await sha256(new TextEncoder().encode(recordSnapshot(r))),existing=wire.simulations.quoteReceipts?.find(x=>x.operationId===op);
 if(existing){
  const bound={operationId:r.plan.operationId,...r.plan.target,lines:r.plan.lines.map(l=>({sourceLine:l.sourceLine,designation:l.designation,vatPercent:l.vatPercent}))};
  assert(existing.reviewSha256===reviewSha256&&existing.simulationId===id&&existing.simulationRevision===revision&&canonical(owned)===canonical(bound),'Identité transfert en conflit');return {kind:'ALREADY_APPLIED' as const,receipt:existing};
 }
 assert(r.destination===name,'Destination de transfert différente');
 confirmQuotePreview(wire.simulations,id,revision,owned,r.plan,acknowledged);
 const expected=quoteReviewFrom(name,raw,wire.simulations,id,revision,owned,r.createdAt);
 assert(same(expected,r),'Revue devis obsolète');
 const receipt:QuoteReceipt={operationId:op,simulationId:expected.plan.source.id,simulationRevision:expected.plan.source.revision,documentId:expected.document.id,reviewSha256,createdAt:r.createdAt};
 const next=appendQuoteReceipt(wire.simulations,wire.simulations.revision,receipt);
 const transition:QuoteTransition={baseline:raw,next,document:expected.document,injectAbort};
 // This private instance has exactly one intended write path, inherited saveDraft.
 const repo=new class extends DocumentVersionLabRepository{
  protected override get documentSchemaVersion(){return schema===17&&extensionLabTarget(this.name)?18:schema}
  override open(){return schema===17?openOsBusinessLab(this.name):openSimulationLab(this.name)}
  override transaction<T>(names:(keyof typeof STORE_KEYS)[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
   if(mode!=='readwrite'||names.some(n=>!Object.hasOwn(STORE_KEYS,n)))return Promise.reject(Error('Transfert isolé incompatible'));
   return guardedBusinessTransaction<T>(this.name,schema,mode,fn,limit,transition);
  }
 }(name);
 await repo.saveDraft(expected.document,null);
 return {kind:'CREATED' as const,receipt};
}

// L10B catalogue: no historical overwrite, classification, stock or cost mutation.
type CatalogReview={destination:string;plan:ReturnType<typeof planCatalogTransfer>;item:CatalogItem;createdAt:string};
function catalogReviewFrom(name:string,raw:Raw,registry:SimulationRegistry,id:unknown,revision:unknown,request:unknown,createdAt:string):CatalogReview{
 const plan=planCatalogTransfer(registry,id,revision,request),base=baseOf(raw).base;
 assert(typeof createdAt==='string'&&Number.isFinite(Date.parse(createdAt))&&new Date(createdAt).toISOString()===createdAt,'Date de revue invalide');
 assert(!base.catalog.some(c=>c.id===plan.item.id||norm(c.designation)===norm(plan.item.designation)),'Article existant ou designation en conflit');
 assert(![...(registry.quoteReceipts??[]),...(registry.catalogReceipts??[]),...(registry.costReceipts??[]),...(registry.projectReceipts??[])].some(r=>r.operationId===plan.operationId),'Identite transfert deja utilisee');
 const item:CatalogItem={id:catalogItemId(plan.operationId),designation:plan.item.designation,unit:plan.item.unit,lastUnitPriceHT:Number(plan.item.unitPriceHT),vatRate:Number(plan.item.vatPercent),usageCount:0,createdAt,updatedAt:createdAt};
 return {destination:name,plan,item,createdAt};
}
async function reviewSimulationCatalogFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown){
 scScopedGuard(name,schema);const raw=await scScopedRead(name,schema),wire=await scWire(raw);
 return catalogReviewFrom(name,raw,wire.simulations,id,revision,structuredClone(request),new Date().toISOString());
}
async function createSimulationCatalogFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown,review:CatalogReview,acknowledged:unknown,limit=ARCHIVE_WIRE_LIMIT,injectAbort=false){
 scScopedGuard(name,schema);assert(acknowledged===true,'Validation transfert explicite requise');
 const owned=structuredClone(request),r=structuredClone(review),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 const op=r.plan.operationId,reviewSha256=await sha256(new TextEncoder().encode(recordSnapshot(r))),existing=wire.simulations.catalogReceipts?.find(x=>x.operationId===op);
 if(existing){
  const bound={operationId:op,sourceLine:r.plan.sourceLine,designation:r.plan.item.designation,vatPercent:r.plan.item.vatPercent};
  assert(existing.reviewSha256===reviewSha256&&existing.simulationId===id&&existing.simulationRevision===revision&&canonical(owned)===canonical(bound),'Identite transfert en conflit');
  return {kind:'ALREADY_APPLIED' as const,receipt:existing};
 }
 assert(r.destination===name,'Destination de transfert différente');
 confirmCatalogPreview(wire.simulations,id,revision,owned,r.plan,acknowledged);
 const expected=catalogReviewFrom(name,raw,wire.simulations,id,revision,owned,r.createdAt);
 assert(same(expected,r),'Revue article obsolete');
 const receipt:CatalogReceipt={operationId:op,simulationId:expected.plan.source.id,simulationRevision:expected.plan.source.revision,itemId:expected.item.id,reviewSha256,createdAt:r.createdAt};
 const next=appendCatalogReceipt(wire.simulations,wire.simulations.revision,receipt);
 const transition:CatalogTransition={baseline:raw,next,item:expected.item,injectAbort};
 const repo=new class extends DocumentVersionLabRepository{
  protected override get documentSchemaVersion(){return schema===17&&extensionLabTarget(this.name)?18:schema}
  override open(){return schema===17?openOsBusinessLab(this.name):openSimulationLab(this.name)}
  override transaction<T>(names:(keyof typeof STORE_KEYS)[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
   if(mode!=='readwrite'||names.some(n=>!Object.hasOwn(STORE_KEYS,n)))return Promise.reject(Error('Transfert isole incompatible'));
   return guardedBusinessTransaction<T>(this.name,schema,mode,fn,limit,transition);
  }
 }(name);
 await repo.saveItem(expected.item,null);
 return {kind:'CREATED' as const,receipt};
}

// R20: reviewed estimate only; append via the existing cost command, never a direct put.
type CostReview={destination:string;plan:ReturnType<typeof planCostTransfer>;item:CatalogItem;workspace:CostWorkspace;createdAt:string};
function costWorkspaceFrom(raw:Raw):CostWorkspace{
 const settings=Object.fromEntries(raw.settings),clients=raw.clients.map(([,v])=>v as Client),documents=raw.documents.map(([,v])=>v as CommercialDocument),catalog=raw.catalog.map(([,v])=>v as CatalogItem);
 const projects=readProjectRegistry(settings[PROJECTS_KEY],{clients,documents}),refs=costReferences(clients,documents,catalog,projects,storedLedger(settings[LEDGER_KEY]));
 return {registry:readCostRegistry(settings[COSTS_KEY],refs),refs,projectsEnabled:projects.enabled,documents};
}
function costReviewFrom(name:string,raw:Raw,registry:SimulationRegistry,id:unknown,revision:unknown,request:unknown,createdAt:string):CostReview{
 const plan=planCostTransfer(registry,id,revision,request),workspace=costWorkspaceFrom(raw),item=raw.catalog.find(([key])=>key===plan.rate.articleId)?.[1] as CatalogItem|undefined;
 if(!item||item.unit!==plan.rate.unit)throw Error('Article ou unite incompatible');
 assert(workspace.registry.enabled,'Module couts desactive');
 assert(typeof createdAt==='string'&&Number.isFinite(Date.parse(createdAt))&&new Date(createdAt).toISOString()===createdAt&&plan.rate.effectiveDate===createdAt.slice(0,10),'Date de cout non courante');
 assert(![...(registry.quoteReceipts??[]),...(registry.catalogReceipts??[]),...(registry.costReceipts??[]),...(registry.projectReceipts??[])].some(r=>r.operationId===plan.operationId),'Identite transfert deja utilisee');
 const old=workspace.registry.history;
 applyCostCommand(old,old.revision,{kind:'ADD_RATE',rate:plan.rate},workspace.refs.costRefs,createdAt);
 return {destination:name,plan,item,workspace,createdAt};
}
async function reviewSimulationCostFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown){
 scScopedGuard(name,schema);const raw=await scScopedRead(name,schema),wire=await scWire(raw);
 return costReviewFrom(name,raw,wire.simulations,id,revision,structuredClone(request),new Date().toISOString());
}
async function createSimulationCostFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown,review:CostReview,acknowledged:unknown,limit=ARCHIVE_WIRE_LIMIT,injectAbort=false){
 scScopedGuard(name,schema);assert(acknowledged===true,'Validation transfert explicite requise');
 const owned=structuredClone(request),r=structuredClone(review),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 const op=r.plan.operationId,reviewSha256=await sha256(new TextEncoder().encode(recordSnapshot(r))),existing=wire.simulations.costReceipts?.find(x=>x.operationId===op);
 if(existing){
  const bound={operationId:op,articleId:r.plan.rate.articleId,effectiveDate:r.plan.rate.effectiveDate};
  assert(existing.reviewSha256===reviewSha256&&existing.simulationId===id&&existing.simulationRevision===revision&&canonical(owned)===canonical(bound),'Identite transfert en conflit');
  assert(costWorkspaceFrom(raw).registry.history.rates.some(x=>x.id===existing.rateId&&same(Object.fromEntries(Object.entries(x).filter(([k])=>k!=='recordedAt')),r.plan.rate)),'Recu cout sans version correspondante');
  return {kind:'ALREADY_APPLIED' as const,receipt:existing};
 }
 assert(r.destination===name,'Destination de transfert différente');
 confirmCostPreview(wire.simulations,id,revision,owned,r.plan,acknowledged);
 const expected=costReviewFrom(name,raw,wire.simulations,id,revision,owned,r.createdAt);
 assert(same(expected,r)&&r.createdAt<=new Date().toISOString()&&r.plan.rate.effectiveDate===new Date().toISOString().slice(0,10),'Revue cout obsolete');
 const receipt:CostReceipt={operationId:op,simulationId:expected.plan.source.id,simulationRevision:expected.plan.source.revision,rateId:expected.plan.rate.id,reviewSha256,createdAt:r.createdAt};
 const next=appendCostReceipt(wire.simulations,wire.simulations.revision,receipt);
 const transition:CostTransition={baseline:raw,next,rate:expected.plan.rate,workspace:expected.workspace,createdAt:r.createdAt,injectAbort};
 const repo=new class extends DocumentVersionLabRepository{
  protected override get documentSchemaVersion(){return schema===17&&extensionLabTarget(this.name)?18:schema}
  override open(){return schema===17?openOsBusinessLab(this.name):openSimulationLab(this.name)}
  override transaction<T>(names:(keyof typeof STORE_KEYS)[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
   if(mode!=='readwrite'||names.some(n=>!Object.hasOwn(STORE_KEYS,n)))return Promise.reject(Error('Transfert isole incompatible'));
   return guardedBusinessTransaction<T>(this.name,schema,mode,fn,limit,transition);
  }
 }(name);
 await mutateCosts(repo,expected.workspace,{kind:'HISTORY',command:{kind:'ADD_RATE',rate:expected.plan.rate}});
 return {kind:'CREATED' as const,receipt};
}

// R21: consistent read-only snapshot of source, article and actual quantity/value journal.
function stockWorkspaceFrom(raw:Raw):StockValueWorkspace{
 const catalog=raw.catalog.map(([,v])=>v as CatalogItem),documents=raw.documents.map(([,v])=>v as CommercialDocument);
 return {state:storedBusinessState(Object.fromEntries(raw.settings)[BUSINESS_KEY],catalog),catalog,documents};
}
async function reviewSimulationStockContextFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown){
 scScopedGuard(name,schema);const raw=await scScopedRead(name,schema),wire=await scWire(raw);
 return {...planStockContext(wire.simulations,id,revision,structuredClone(request),stockWorkspaceFrom(raw)),destination:name};
}
async function confirmSimulationStockContextFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown,reviewed:unknown,acknowledged:unknown){
 scScopedGuard(name,schema);const owned=structuredClone(request),review=structuredClone(reviewed),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 assert(review&&typeof review==='object'&&Object.hasOwn(review,'destination'),'Destination stock absente');
 const {destination,...plan}=review as Record<string,unknown>;assert(destination===name,'Destination stock différente');
 return {...confirmStockContext(wire.simulations,id,revision,owned,plan,acknowledged,stockWorkspaceFrom(raw)),destination:name};
}

// L10D: read-only review on one consistent raw snapshot. Digest binds all relevant records, not only sums.
async function reconciliationReviewFrom(name:string,raw:Raw,registry:SimulationRegistry,id:unknown,revision:unknown,request:unknown){
 const settings=Object.fromEntries(raw.settings),workspace={documents:raw.documents.map(([,v])=>v as CommercialDocument),ledger:storedLedger(settings[LEDGER_KEY]),modules:settings[MODULE_SETTINGS_KEY],today:localDate()};
 const plan=reconciliationPlan(registry,id,revision,request,workspace);
 return {destination:name,workspaceSha256:await sha256(new TextEncoder().encode(recordSnapshot(workspace))),plan};
}
async function reviewSimulationReconciliationFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown){
 scScopedGuard(name,schema);const owned=structuredClone(request),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 return reconciliationReviewFrom(name,raw,wire.simulations,id,revision,owned);
}
async function confirmSimulationReconciliationFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown,reviewed:unknown,acknowledged:unknown){
 scScopedGuard(name,schema);assert(acknowledged===true,'Revue SC explicite requise');
 const owned=structuredClone(request),prior=structuredClone(reviewed),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 const expected=await reconciliationReviewFrom(name,raw,wire.simulations,id,revision,owned);
 assert(same(expected,prior),'Rapprochement SC obsolète ou destination différente');
 return expected; // No persistent write, no receipt, no sync.
}

// Project transfer creates one empty dossier through the existing guarded command.
type ProjectReview={destination:string;plan:ReturnType<typeof planProjectTransfer>;client:Client;workspace:ProjectWorkspaceSnapshot;createdAt:string};
function projectWorkspaceFrom(raw:Raw):ProjectWorkspaceSnapshot{
 const clients=raw.clients.map(([,v])=>v as Client),documents=raw.documents.map(([,v])=>v as CommercialDocument);
 return {registry:readProjectRegistry(Object.fromEntries(raw.settings)[PROJECTS_KEY],{clients,documents}),clients,documents};
}
function projectReviewFrom(name:string,raw:Raw,registry:SimulationRegistry,id:unknown,revision:unknown,request:unknown,createdAt:string):ProjectReview{
 const plan=planProjectTransfer(registry,id,revision,request),workspace=projectWorkspaceFrom(raw),client=workspace.clients.find(c=>c.id===plan.project.clientId);
 if(!client||(client.company.trim()||client.name.trim())!==plan.clientName)throw Error('Client dossier absent ou modifie');
 assert(workspace.registry.enabled,'Module dossiers desactive');
 assert(typeof createdAt==='string'&&Number.isFinite(Date.parse(createdAt))&&new Date(createdAt).toISOString()===createdAt,'Date revue invalide');
 assert(!workspace.registry.state.projects.some(p=>p.id===plan.project.id||(p.clientId===client.id&&norm(p.title)===norm(plan.project.title))),'Dossier existant ou titre en conflit');
 assert(![...(registry.quoteReceipts??[]),...(registry.catalogReceipts??[]),...(registry.costReceipts??[]),...(registry.projectReceipts??[])].some(r=>r.operationId===plan.operationId),'Identite transfert deja utilisee');
 const old=workspace.registry;
 applyProjectCommand(old.state,old.state.revision,{kind:'CREATE',...plan.project},workspace,createdAt);
 return {destination:name,plan,client,workspace,createdAt};
}
async function reviewSimulationProjectFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown){
 scScopedGuard(name,schema);const raw=await scScopedRead(name,schema),wire=await scWire(raw);
 return projectReviewFrom(name,raw,wire.simulations,id,revision,structuredClone(request),new Date().toISOString());
}
async function createSimulationProjectFor(schema:16|17,name:string,id:unknown,revision:unknown,request:unknown,review:ProjectReview,acknowledged:unknown,limit=ARCHIVE_WIRE_LIMIT,injectAbort=false){
 scScopedGuard(name,schema);assert(acknowledged===true,'Validation transfert explicite requise');
 const owned=structuredClone(request),r=structuredClone(review),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 const op=r.plan.operationId,reviewSha256=await sha256(new TextEncoder().encode(recordSnapshot(r))),existing=wire.simulations.projectReceipts?.find(x=>x.operationId===op);
 if(existing){
  const bound={operationId:op,clientId:r.plan.project.clientId,clientName:r.plan.clientName,title:r.plan.project.title,description:r.plan.project.description};
  assert(existing.reviewSha256===reviewSha256&&existing.simulationId===id&&existing.simulationRevision===revision&&canonical(owned)===canonical(bound),'Identite transfert en conflit');
  assert(projectWorkspaceFrom(raw).registry.state.projects.some(p=>p.id===existing.projectId&&p.clientId===r.plan.project.clientId),'Recu dossier sans cible correspondante');
  return {kind:'ALREADY_APPLIED' as const,receipt:existing};
 }
 assert(r.destination===name,'Destination de transfert différente');
 confirmProjectPreview(wire.simulations,id,revision,owned,r.plan,acknowledged);
 const expected=projectReviewFrom(name,raw,wire.simulations,id,revision,owned,r.createdAt);
 assert(same(expected,r)&&r.createdAt<=new Date().toISOString(),'Revue dossier obsolete');
 const receipt:ProjectReceipt={operationId:op,simulationId:expected.plan.source.id,simulationRevision:expected.plan.source.revision,projectId:expected.plan.project.id,reviewSha256,createdAt:r.createdAt};
 const next=appendProjectReceipt(wire.simulations,wire.simulations.revision,receipt),projectCommand={kind:'CREATE' as const,...expected.plan.project};
 const transition:ProjectTransition={baseline:raw,next,projectCommand,workspace:expected.workspace,createdAt:r.createdAt,injectAbort};
 const repo=new class extends DocumentVersionLabRepository{
  protected override get documentSchemaVersion(){return schema===17&&extensionLabTarget(this.name)?18:schema}
  override open(){return schema===17?openOsBusinessLab(this.name):openSimulationLab(this.name)}
  override transaction<T>(names:(keyof typeof STORE_KEYS)[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
   if(mode!=='readwrite'||names.some(n=>!Object.hasOwn(STORE_KEYS,n)))return Promise.reject(Error('Transfert isole incompatible'));
   return guardedBusinessTransaction<T>(this.name,schema,mode,fn,limit,transition);
  }
 }(name);
 await mutateProjects(repo,expected.workspace.registry.revision,{kind:'PROJECT',command:projectCommand});
 return {kind:'CREATED' as const,receipt};
}


// L10C: exact reviewed file and destination registry; import creates a new draft only.
// The visible source note is editable draft metadata, not authenticated source identity.
type PortableReview={destination:string;plan:ReturnType<typeof reviewPortableImport>;inputFormat:'NATIVE'|'CSV'|'XLSX';fileSha256:string;destinationSha256:string;command:{kind:'CREATE';id:string;draft:ReturnType<typeof parseSimulationDraft>}};
async function portableReviewFrom(name:string,registry:SimulationRegistry,newId:unknown,format:unknown,input:unknown,xlsxSha256?:string):Promise<PortableReview>{
 const plan=reviewPortableImport(registry,newId,format,input);
 const inputFormat=xlsxSha256?'XLSX':plan.format,fileSha256=xlsxSha256??await sha256(new TextEncoder().encode(plan.wire)),destinationSha256=await sha256(new TextEncoder().encode(recordSnapshot(registry)));
 const native=format==='NATIVE'?readNativeSnapshot(plan.wire).source:null;
 const note='[SC IMPORT '+inputFormat+' SHA-256 '+fileSha256+(native?' source '+native.id+' rev '+native.revision:'')+'; revue locale requise]';
 const original=plan.command.draft.sourceText;
 const draft=parseSimulationDraft({...plan.command.draft,sourceText:original?original+'\n'+note:note});
 const command={kind:'CREATE' as const,id:plan.command.id,draft};
 mutateSimulationRegistry(registry,registry.revision,command);
 return {destination:name,plan,inputFormat,fileSha256,destinationSha256,command};
}
async function reviewSimulationFileFor(schema:16|17,name:string,newId:unknown,format:unknown,input:unknown){
 scScopedGuard(name,schema);const raw=await scScopedRead(name,schema),wire=await scWire(raw);
 return portableReviewFrom(name,wire.simulations,newId,format,input);
}
async function importSimulationFileFor(schema:16|17,name:string,newId:unknown,format:unknown,input:unknown,review:PortableReview,acknowledged:unknown,limit=ARCHIVE_WIRE_LIMIT,injectAbort=false){
 scScopedGuard(name,schema);assert(acknowledged===true,'Validation import explicite requise');
 const owned=structuredClone(review),raw=await scScopedRead(name,schema),wire=await scWire(raw);
 confirmPortablePreview(wire.simulations,newId,format,input,owned.plan,acknowledged);
 const expected=await portableReviewFrom(name,wire.simulations,newId,format,input);
 assert(same(expected,owned),'Revue import obsolète');
 return commitPortableDraft(schema,name,raw,wire,expected,limit,injectAbort);
}
async function commitPortableDraft(schema:16|17,name:string,raw:Raw,wire:SimulationBackupWire,expected:PortableReview,limit:number,injectAbort:boolean){
 const next=mutateSimulationRegistry(wire.simulations,wire.simulations.revision,expected.command);
 await assertScopedSimulationBudget(raw,wire,next,limit,schema);
 await scScopedTransaction<void>(name,schema,'readwrite',(tx,current,set,fail)=>{try{
  assert(rawSame(current,raw),'Données locales modifiées depuis la revue import');
  tx.objectStore(SC_STORE).put(next,SC_KEY);if(injectAbort)throw Error('Annulation import SC');set(undefined);
 }catch(e){fail(e);}});
 return next;
}

async function reviewSimulationWorkbookFor(schema:16|17,name:string,newId:unknown,file:Blob){
 scScopedGuard(name,schema);const p=await readSimulationXlsx(file);
 if(p.review.status!=='READY_FOR_REVIEW'||typeof p.csv!=='string')throw Error('Classeur SC refusé');
 const raw=await scScopedRead(name,schema),wire=await scWire(raw);
 return portableReviewFrom(name,wire.simulations,newId,'CSV',p.csv,p.fileSha256);
}
async function importSimulationWorkbookFor(schema:16|17,name:string,newId:unknown,file:Blob,review:PortableReview,acknowledged:unknown,limit=ARCHIVE_WIRE_LIMIT,injectAbort=false){
 scScopedGuard(name,schema);assert(acknowledged===true,'Validation import explicite requise');
 const owned=structuredClone(review),p=await readSimulationXlsx(file);
 if(p.review.status!=='READY_FOR_REVIEW'||typeof p.csv!=='string')throw Error('Classeur SC refusé');
 const raw=await scScopedRead(name,schema),wire=await scWire(raw),expected=await portableReviewFrom(name,wire.simulations,newId,'CSV',p.csv,p.fileSha256);
 assert(same(expected,owned),'Revue classeur obsolète');
 return commitPortableDraft(schema,name,raw,wire,expected,limit,injectAbort);
}

// OS-04B2: development-loopback qualification only, never a commercial writer.
const OS_STORE='osReminders',OS_KEY='registry-v1';
function osLabGuard(name:string){
 assert(osCompiledTarget(name)||(import.meta.env.DEV&&!RELEASE&&!SC_RELEASE_MODE&&typeof location!=='undefined'&&location.origin==='http://127.0.0.1:4194'&&globalThis.isSecureContext&&/^factea-docu-lab-u3c-sc16-os04-[a-z0-9-]{1,80}$/.test(name)),'OS17 qualification isolée requise');
}
function osLabSchema(tx:IDBTransaction){
 const keys:Record<string,string|null>={...STORE_KEYS,[STORE]:null,[SC_STORE]:null,[OS_STORE]:null};
 assert(tx.db.version===17&&tx.db.objectStoreNames.length===Object.keys(keys).length&&Object.entries(keys).every(([n,k])=>tx.db.objectStoreNames.contains(n)&&tx.objectStore(n).keyPath===k),'Schéma OS17 invalide');
}
async function osLabTransaction<T>(name:string,mode:IDBTransactionMode,fn:(tx:IDBTransaction,raw:Raw,set:(v:T)=>void,fail:(e:unknown)=>void)=>void){
 osLabGuard(name);
 if(extensionLabTarget(name))return extensionTransaction<T>(name,18,mode,(tx,raw,set,fail)=>{
  // Every legacy writer passes this gate; new registry is immutable on that path.
  let submitted=false;
  fn(tx,raw,value=>{
   if(submitted){fail(Error('Transaction DB18 terminée plusieurs fois'));return}submitted=true;
   if(mode==='readonly'){set(value);return}
   collect(tx,after=>{try{assert(same(after[CUSTOM_STORE],raw[CUSTOM_STORE]),'Registre personnalisé immuable via commande historique');assertExtensionRawBudget(after);set(value)}catch(e){fail(e)}},fail);
  },fail);
 });
 const db=await open(name,17);
 try{return await new Promise<T>((resolve,reject)=>{
  const tx=db.transaction(Array.from(db.objectStoreNames),mode);let value:T,cause:unknown;
  const fail=(e:unknown)=>{cause=e;try{tx.abort()}catch{}};
  tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(cause??tx.error??Error('Transaction OS annulée'));
  try{osLabSchema(tx);collect(tx,raw=>fn(tx,raw,v=>value=v,fail),fail)}catch(e){fail(e)}
 })}finally{db.close()}
}
const osLabRead=(name:string)=>osLabTransaction<Raw>(name,'readonly',(_tx,raw,set)=>set(raw));
async function validateOsSnapshot(raw:Raw){
 assert(raw.smartCalculations?.length===1&&raw.smartCalculations[0][0]==='registry-v1','Registre SC absent ou inconnu');
 assert(raw.osReminders?.length===1&&raw.osReminders[0][0]==='registry-v1','Registre OS absent ou inconnu');
 return validateOsSnapshotParts(baseOf(raw),rowsOf(raw),Object.fromEntries(raw.settings)['pdf-archive-index-v1'],raw.smartCalculations[0][1],raw.osReminders[0][1],ARCHIVE_WIRE_LIMIT-extensionOverhead(raw));
}

async function osLabWire(raw:Raw){
 const {parseOsBackup}=await import('./osBackup.ts');
 assert(raw[OS_STORE]?.length===1&&raw[OS_STORE][0][0]===OS_KEY,'Registre OS absent ou inconnu');
 return parseOsBackup({version:16,core:await scWire(raw),reminders:raw[OS_STORE][0][1]});
}
const osCoreToken=(name:string,w:SimulationBackupWire)=>sha256(new TextEncoder().encode(recordSnapshot([name,simulationContent(w)])));
export async function reviewOsMigrationLab(name:string){
 assert(!extensionLabTarget(name),'Ancien chemin V16 interdit en DB18');osLabGuard(name);const core=await scWire(await readRaw(name,16));
 return {version:16 as const,token:await osCoreToken(name,core),core};
}
export async function migrateOsLab(name:string,review:{version:number;token:string},bytes:Uint8Array,password:string,injectAbort=false){
 assert(!extensionLabTarget(name),'Ancien chemin V16 interdit en DB18');osLabGuard(name);const r=structuredClone(review),raw=await readRaw(name,16),core=await scWire(raw);
 assert(r.version===16&&r.token===await osCoreToken(name,core),'Revue OS obsolète');
 const {decryptSimulationBackup}=await import('./encryptedBackup.ts');
 const incoming=await decryptSimulationBackup(bytes,password);
 assert(simulationContent(core)===simulationContent(incoming),'Sauvegarde DB16 différente');
 const {emptyReminderRegistry}=await import('../domain/osReminderRegistry.ts'),{parseOsBackup}=await import('./osBackup.ts');
 const next=await parseOsBackup({version:16,core,reminders:emptyReminderRegistry()});
 await new Promise<void>((resolve,reject)=>{
  const req=indexedDB.open(name,17);let stopped=false,cause:unknown,changed=false;
  req.onblocked=()=>{stopped=true;reject(Error('Migration OS bloquée'))};req.onerror=()=>reject(cause??req.error);
  req.onupgradeneeded=e=>{const tx=req.transaction!,fail=(error:unknown)=>{cause=error;tx.abort()};try{
   assert(!stopped&&e.oldVersion===16,'Migration OS incompatible');
   collect(tx,current=>{assert(rawSame(current,raw),'Base modifiée depuis la revue OS');req.result.createObjectStore(OS_STORE).add(next.reminders,OS_KEY);if(injectAbort)throw Error('Annulation OS');changed=true},fail)
  }catch(e){fail(e)}};
  req.onsuccess=()=>{req.result.close();if(stopped||!changed)reject(Error('Migration OS concurrente'));else resolve()}
 });
 return exportOsLab(name);
}
export async function exportOsLab(name:string){assert(!extensionLabTarget(name),'DB18 : export V17 obligatoire');return osLabWire(await osLabRead(name))}
/** Read only the simulation registry, including DB18 partitions; never expose a legacy backup envelope. */
export async function readOsSimulationRegistryLab(name:string){const raw=await osLabRead(name);await validateOsSnapshot(raw);return (await scWire(raw)).simulations}
export async function verifyOsLab(name:string){await validateOsSnapshot(await osLabRead(name))}
export async function mutateOsReminderLab(name:string,expected:number,command:Parameters<typeof import('../domain/osReminderRegistry.ts').applyReminderCommand>[2],today:string,now:string,injectAbort=false,scope?:import('../domain/osReminderRegistry.ts').ReminderTarget){
 osLabGuard(name);const owned=structuredClone(command),reviewed=scope?structuredClone(scope):null,raw=await osLabRead(name),wire=await validateOsSnapshot(raw);
 const {buildOsObjectIndex}=await import('../domain/osContext.ts'),{applyReminderCommand,assertReminderScope}=await import('../domain/osReminderRegistry.ts');
 const base=wire.base.base,projects=base.projects?.state??{version:1,revision:0,projects:[],links:[]};
 const objects=buildOsObjectIndex({clients:base.clients,documents:base.documents,projects});
 const identities=new Map<string,string>([...base.clients.map(c=>[JSON.stringify(['CONTACT',c.id]),c.createdAt] as const),...projects.projects.map(p=>[JSON.stringify(['PROJECT',p.id]),p.createdAt] as const)]);
 if(reviewed){assertReminderScope(wire.reminders,reviewed,owned,identities);if(reviewed.kind==='PROJECT')assert(base.projects?.enabled===true,'Module dossiers désactivé');}
 const reminders=applyReminderCommand(wire.reminders,expected,owned,objects,identities,today,now);
 assertOsSnapshotBudget(wire.base,wire.archives,wire.simulations,reminders);
 await osLabTransaction<void>(name,'readwrite',(tx,current,set,fail)=>{try{
  assert(rawSame(current,raw),'Données locales modifiées depuis la revue OS');tx.objectStore(OS_STORE).put(reminders,OS_KEY);if(injectAbort)throw Error('Annulation OS');set(undefined)
 }catch(e){fail(e)}});
 return reminders;
}
/** Limited restore: same commercial core only; authenticated append-only reminder history. */
export async function restoreOsRemindersLab(name:string,expectedRevision:number,bytes:Uint8Array,password:string,injectAbort=false){
 assert(!extensionLabTarget(name),'Ancien chemin V16 interdit en DB18');osLabGuard(name);const raw=await osLabRead(name),local=await osLabWire(raw);
 const {decryptOsBackup}=await import('./encryptedBackup.ts'),incoming=await decryptOsBackup(bytes,password);
 assert(expectedRevision===local.reminders.revision&&simulationContent(local.core)===simulationContent(incoming.core),'Restauration OS différente ou obsolète');
 const {admitReminderRestore}=await import('../domain/osReminderRegistry.ts'),reminders=admitReminderRestore(local.reminders,incoming.reminders);
 const {parseOsBackup}=await import('./osBackup.ts');await parseOsBackup({...local,reminders});
 await osLabTransaction<void>(name,'readwrite',(tx,current,set,fail)=>{try{
  assert(rawSame(current,raw),'Données locales modifiées depuis la revue OS');tx.objectStore(OS_STORE).put(reminders,OS_KEY);if(injectAbort)throw Error('Annulation OS');set(undefined)
 }catch(e){fail(e)}});
 return reminders;
}

// OS-04B3: authenticated fresh restore and reviewed conservative merge, lab only.
export async function initializeOsBackupLab(name:string,bytes:Uint8Array,password:string,injectAbort=false){
 assert(!extensionLabTarget(name),'Ancien chemin V16 interdit en DB18');osLabGuard(name);const existing=(await indexedDB.databases()).find(d=>d.name===name);
 // An aborted first creation may leave an uncommitted version-0 listing. Never delete it;
 // only the actual versionchange transaction may prove the destination is virgin.
 assert(!existing||existing.version===0,'Base de destination déjà présente');
 const {decryptOsBackup}=await import('./encryptedBackup.ts'),{parseOsBackup}=await import('./osBackup.ts');
 const wire=await decryptOsBackup(bytes,password),parsed=await parseArchiveBackup(wire.core.archive);
 const incoming=await admit(wire.core.archive,true),staged=await stage(incoming.base),archive=await archiveBackupWire(baseOf(staged),parsed.archives);
 assert(archiveWireContent(archive)===archiveWireContent(wire.core.archive),'Restauration OS différente');
 const next=await parseOsBackup({...wire,core:{...wire.core,archive}});
 await new Promise<void>((resolve,reject)=>{
  const req=indexedDB.open(name,17);let stopped=false,cause:unknown,created=false;
  req.onblocked=()=>{stopped=true;reject(Error('Initialisation OS bloquée'))};req.onerror=()=>reject(cause??req.error);
  req.onupgradeneeded=e=>{const tx=req.transaction!;try{
   assert(!stopped&&e.oldVersion===0&&req.result.objectStoreNames.length===0,'Base de destination déjà présente');
   for(const [n,k] of Object.entries(STORE_KEYS))req.result.createObjectStore(n,k?{keyPath:k}:undefined);
   req.result.createObjectStore(STORE);req.result.createObjectStore(SC_STORE);req.result.createObjectStore(OS_STORE);writeCore(tx,staged,false);
   for(const row of parsed.archives)tx.objectStore(STORE).add(row,row.id);
   tx.objectStore('settings').add(archive.index,INDEX);tx.objectStore(SC_STORE).add(next.core.simulations,SC_KEY);tx.objectStore(OS_STORE).add(next.reminders,OS_KEY);
   if(injectAbort)throw Error('Annulation initialisation OS');created=true
  }catch(e){cause=e;tx.abort()}};
  req.onsuccess=()=>{req.result.close();if(!created||stopped)reject(Error('Base de destination déjà présente'));else resolve()}
 });
 return exportOsLab(name);
}
type OsReview={destination:string;localToken:string;incomingToken:string;nextToken:string};
type OsWire=Awaited<ReturnType<typeof osLabWire>>;
const osContent=(wire:OsWire)=>recordSnapshot({core:simulationContent(wire.core),reminders:wire.reminders});
const osRestoreToken=(wire:OsWire)=>sha256(new TextEncoder().encode(osContent(wire)));
async function planOsRestore(raw:Raw,bytes:Uint8Array,password:string){
 const {decryptOsBackup}=await import('./encryptedBackup.ts'),{parseOsBackup}=await import('./osBackup.ts'),{admitReminderRestore}=await import('../domain/osReminderRegistry.ts');
 const local=await osLabWire(raw),incoming=await decryptOsBackup(bytes,password);
 const reminders=admitReminderRestore(local.reminders,incoming.reminders);
 const {next:core,plan}=await planSimulationRestore(raw,incoming.core);
 const next=await parseOsBackup({version:16,core,reminders});
 return {local,incoming,next,plan};
}
async function osReviewFrom(name:string,p:Awaited<ReturnType<typeof planOsRestore>>):Promise<OsReview>{
 return {destination:name,localToken:await osRestoreToken(p.local),incomingToken:await osRestoreToken(p.incoming),nextToken:await osRestoreToken(p.next)};
}
export async function reviewOsBackupRestoreLab(name:string,bytes:Uint8Array,password:string){
 assert(!extensionLabTarget(name),'Ancien chemin V16 interdit en DB18');osLabGuard(name);const owned=new Uint8Array(bytes);
 return osReviewFrom(name,await planOsRestore(await osLabRead(name),owned,password));
}
export async function restoreOsBackupLab(name:string,bytes:Uint8Array,password:string,review:OsReview,injectAbort=false){
 assert(!extensionLabTarget(name),'Ancien chemin V16 interdit en DB18');osLabGuard(name);const owned=new Uint8Array(bytes),r=structuredClone(review),raw=await osLabRead(name),p=await planOsRestore(raw,owned,password);
 assert(same(r,await osReviewFrom(name,p)),'Revue restauration OS obsolète');
 await osLabTransaction<void>(name,'readwrite',(tx,current,set,fail)=>{try{
  assert(rawSame(raw,current),'Données locales modifiées depuis la revue OS');
  writeCore(tx,p.plan.staged,true);for(const row of p.plan.added)tx.objectStore(STORE).add(row,row.id);
  tx.objectStore('settings').add(p.next.core.archive.index,INDEX);tx.objectStore(SC_STORE).put(p.next.core.simulations,SC_KEY);tx.objectStore(OS_STORE).put(p.next.reminders,OS_KEY);
  if(injectAbort)throw Error('Annulation restauration OS');set(undefined)
 }catch(e){fail(e)}});
 return p.next;
}

// OS-04B4A: explicit lab adapter; the DB16 and commercial call paths stay unchanged.
export async function openOsBusinessLab(name:string){osLabGuard(name);if(extensionLabTarget(name)){if(companyIdFor(name))await extensionRaw(name,18);return extensionOpen(name,18);}const db=await open(name,17);try{const tx=db.transaction(Array.from(db.objectStoreNames),'readonly');osLabSchema(tx);return db}catch(e){db.close();throw e}}
export function osBusinessTransactionLab<T>(name:string,mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void,limit=ARCHIVE_WIRE_LIMIT):Promise<T>{osLabGuard(name);return guardedBusinessTransaction(name,17,mode,fn,limit)}

type Tail<T extends unknown[]>=T extends [unknown,...infer R]?R:never;
function scScopedGuard(name:string,schema:16|17){if(schema===17)osLabGuard(name);else scGuard(name)}
async function scScopedRead(name:string,schema:16|17){scScopedGuard(name,schema);if(schema===16)return readRaw(name,16);const raw=await osLabRead(name);await osLabWire(raw);return raw}
function archiveScopedTransaction<T>(name:string,schema:15|16|17,mode:IDBTransactionMode,fn:(tx:IDBTransaction,raw:Raw,set:(v:T)=>void,fail:(e:unknown)=>void)=>void){return schema===17?osLabTransaction<T>(name,mode,fn):transact<T>(name,schema,mode,fn)}
function scScopedTransaction<T>(name:string,schema:16|17,mode:IDBTransactionMode,fn:(tx:IDBTransaction,raw:Raw,set:(v:T)=>void,fail:(e:unknown)=>void)=>void){scScopedGuard(name,schema);return archiveScopedTransaction<T>(name,schema,mode,fn)}
async function assertScopedSimulationBudget(raw:Raw,wire:SimulationBackupWire,next:SimulationRegistry,limit:number,schema:16|17){
 if(schema===16){assertSimulationBackupBudget({...wire,simulations:next},limit);return}
 const {parseOsBackup}=await import('./osBackup.ts');const os=await osLabWire(raw);await parseOsBackup({...os,core:{...wire,simulations:next}},limit)
}

export function mutateSimulationLab(...args:Tail<Parameters<typeof mutateSimulationLabFor>>){return mutateSimulationLabFor(16,...args)}
export function mutateOsSimulationLab(...args:Tail<Parameters<typeof mutateSimulationLabFor>>){return mutateSimulationLabFor(17,...args)}

export function reviewSimulationQuote(...args:Tail<Parameters<typeof reviewSimulationQuoteFor>>){return reviewSimulationQuoteFor(16,...args)}
export function reviewOsSimulationQuoteLab(...args:Tail<Parameters<typeof reviewSimulationQuoteFor>>){return reviewSimulationQuoteFor(17,...args)}

export function createSimulationQuote(...args:Tail<Parameters<typeof createSimulationQuoteFor>>){return createSimulationQuoteFor(16,...args)}
export function createOsSimulationQuoteLab(...args:Tail<Parameters<typeof createSimulationQuoteFor>>){return createSimulationQuoteFor(17,...args)}

export function reviewSimulationCatalog(...args:Tail<Parameters<typeof reviewSimulationCatalogFor>>){return reviewSimulationCatalogFor(16,...args)}
export function reviewOsSimulationCatalogLab(...args:Tail<Parameters<typeof reviewSimulationCatalogFor>>){return reviewSimulationCatalogFor(17,...args)}

export function createSimulationCatalog(...args:Tail<Parameters<typeof createSimulationCatalogFor>>){return createSimulationCatalogFor(16,...args)}
export function createOsSimulationCatalogLab(...args:Tail<Parameters<typeof createSimulationCatalogFor>>){return createSimulationCatalogFor(17,...args)}

export function reviewSimulationCost(...args:Tail<Parameters<typeof reviewSimulationCostFor>>){return reviewSimulationCostFor(16,...args)}
export function reviewOsSimulationCostLab(...args:Tail<Parameters<typeof reviewSimulationCostFor>>){return reviewSimulationCostFor(17,...args)}

export function createSimulationCost(...args:Tail<Parameters<typeof createSimulationCostFor>>){return createSimulationCostFor(16,...args)}
export function createOsSimulationCostLab(...args:Tail<Parameters<typeof createSimulationCostFor>>){return createSimulationCostFor(17,...args)}

export function reviewSimulationProject(...args:Tail<Parameters<typeof reviewSimulationProjectFor>>){return reviewSimulationProjectFor(16,...args)}
export function reviewOsSimulationProjectLab(...args:Tail<Parameters<typeof reviewSimulationProjectFor>>){return reviewSimulationProjectFor(17,...args)}

export function createSimulationProject(...args:Tail<Parameters<typeof createSimulationProjectFor>>){return createSimulationProjectFor(16,...args)}
export function createOsSimulationProjectLab(...args:Tail<Parameters<typeof createSimulationProjectFor>>){return createSimulationProjectFor(17,...args)}

export function reviewSimulationStockContext(...args:Tail<Parameters<typeof reviewSimulationStockContextFor>>){return reviewSimulationStockContextFor(16,...args)}
export function reviewOsSimulationStockContextLab(...args:Tail<Parameters<typeof reviewSimulationStockContextFor>>){return reviewSimulationStockContextFor(17,...args)}

export function confirmSimulationStockContext(...args:Tail<Parameters<typeof confirmSimulationStockContextFor>>){return confirmSimulationStockContextFor(16,...args)}
export function confirmOsSimulationStockContextLab(...args:Tail<Parameters<typeof confirmSimulationStockContextFor>>){return confirmSimulationStockContextFor(17,...args)}

export function reviewSimulationReconciliation(...args:Tail<Parameters<typeof reviewSimulationReconciliationFor>>){return reviewSimulationReconciliationFor(16,...args)}
export function reviewOsSimulationReconciliationLab(...args:Tail<Parameters<typeof reviewSimulationReconciliationFor>>){return reviewSimulationReconciliationFor(17,...args)}

export function confirmSimulationReconciliation(...args:Tail<Parameters<typeof confirmSimulationReconciliationFor>>){return confirmSimulationReconciliationFor(16,...args)}
export function confirmOsSimulationReconciliationLab(...args:Tail<Parameters<typeof confirmSimulationReconciliationFor>>){return confirmSimulationReconciliationFor(17,...args)}

export function reviewSimulationFile(...args:Tail<Parameters<typeof reviewSimulationFileFor>>){return reviewSimulationFileFor(16,...args)}
export function reviewOsSimulationFileLab(...args:Tail<Parameters<typeof reviewSimulationFileFor>>){return reviewSimulationFileFor(17,...args)}

export function importSimulationFile(...args:Tail<Parameters<typeof importSimulationFileFor>>){return importSimulationFileFor(16,...args)}
export function importOsSimulationFileLab(...args:Tail<Parameters<typeof importSimulationFileFor>>){return importSimulationFileFor(17,...args)}

export function reviewSimulationWorkbook(...args:Tail<Parameters<typeof reviewSimulationWorkbookFor>>){return reviewSimulationWorkbookFor(16,...args)}
export function reviewOsSimulationWorkbookLab(...args:Tail<Parameters<typeof reviewSimulationWorkbookFor>>){return reviewSimulationWorkbookFor(17,...args)}

export function importSimulationWorkbook(...args:Tail<Parameters<typeof importSimulationWorkbookFor>>){return importSimulationWorkbookFor(16,...args)}
export function importOsSimulationWorkbookLab(...args:Tail<Parameters<typeof importSimulationWorkbookFor>>){return importSimulationWorkbookFor(17,...args)}

export function archiveOsSimulationVersionLab(name:string,id:string,version:number,reviewedEntry:string,reviewedSource:string){osLabGuard(name);return archiveVersionFor(name,17,id,version,reviewedEntry,reviewedSource)}
export function readOsSimulationArchiveVersionLab(name:string,id:string,version:number,reviewedEntry:string,reviewedSource:string){osLabGuard(name);return readArchiveVersionFor(name,17,id,version,reviewedEntry,reviewedSource)}
export function authorizeOsSimulationArchiveDiffusionLab(name:string,id:string,reviewed:ViewableVersion,reviewedSource:string,sha:string|null){osLabGuard(name);return authorizeArchiveDiffusionFor(name,17,id,reviewed,reviewedSource,sha)}

/** Single-snapshot contextual projection. Old targets are not rebound to reused IDs. */
export async function readOsContextReminderLab(name:string,scope:import('../domain/osReminderRegistry.ts').ReminderTarget){
 osLabGuard(name);const target=structuredClone(scope),raw=await osLabRead(name),wire=await validateOsSnapshot(raw),base=wire.base.base;
 const projects=base.projects?.state??{version:1,revision:0,projects:[],links:[]};
 const {buildOsObjectIndex,resolveOsObject}=await import('../domain/osContext.ts'),{scopedReminderRows}=await import('../domain/osReminderRegistry.ts');
 const object=resolveOsObject(buildOsObjectIndex({clients:base.clients,documents:base.documents,projects}),target);
 const record=target.kind==='CONTACT'?base.clients.find(c=>c.id===target.id):projects.projects.find(p=>p.id===target.id);
 if(!object||!record||record.createdAt!==target.createdAt||(target.kind==='PROJECT'&&base.projects?.enabled!==true))throw Error('Objet indisponible ou modifié');
 return {revision:wire.reminders.revision,rows:scopedReminderRows(wire.reminders,target),canSchedule:!object.archived};
}
export function mutateOsContextReminderLab(name:string,expected:number,scope:import('../domain/osReminderRegistry.ts').ReminderTarget,command:import('../domain/osReminderRegistry.ts').ReminderCommand,today:string,now:string){
 return mutateOsReminderLab(name,expected,command,today,now,false,scope);
}

export async function readOsAgendaLab(name:string,today:string){
 osLabGuard(name);const raw=await osLabRead(name),wire=await validateOsSnapshot(raw),base=wire.base.base;
 const {projectOsAgenda}=await import('../domain/osAgenda.ts');
 return projectOsAgenda({clients:base.clients,documents:base.documents,projects:base.projects,modules:base.modules,reminders:wire.reminders,revision:wire.reminders.revision},today);
}

/** One admitted DB17 readonly snapshot for the agenda and selected period, no second DB query. */
export async function readOsBusinessAgendaLab(name:string,today:string,period:import('../domain/osBusinessSummary.ts').SummaryPeriod){
 osLabGuard(name);const raw=await osLabRead(name),wire=await validateOsSnapshot(raw),base=wire.base.base;
 const [{projectOsAgenda},{summarizeOsBusiness}]=await Promise.all([import('../domain/osAgenda.ts'),import('../domain/osBusinessSummary.ts')]);
 const agenda=projectOsAgenda({clients:base.clients,documents:base.documents,projects:base.projects,modules:base.modules,reminders:wire.reminders,revision:wire.reminders.revision},today);
 const summary=summarizeOsBusiness({documents:base.documents,expenses:storedLedger(base.ledger).expenses,modules:base.modules},today,period);
 return {...agenda,summary};
}

async function osSearchSnapshot(name:string){
 osLabGuard(name);const raw=await osLabRead(name),wire=await validateOsSnapshot(raw),base=wire.base.base;
 const {buildOsSearch}=await import('../domain/osSearch.ts');
 return {rows:buildOsSearch({clients:base.clients,documents:base.documents,projects:base.projects,simulations:wire.simulations,reminders:wire.reminders}),documents:base.documents};
}
export async function readOsSearchLab(name:string){return (await osSearchSnapshot(name)).rows}
export async function resolveOsSearchLab(name:string,reviewed:import('../domain/osSearch.ts').SearchRow){
 const input=structuredClone(reviewed),snapshot=await osSearchSnapshot(name),{resolveOsSearch}=await import('../domain/osSearch.ts'),row=resolveOsSearch(snapshot.rows,input);
 return {row,document:row.kind==='DOCUMENT'?snapshot.documents.find(d=>d.id===row.id)??null:null};
}

/** The library indexes only verified, already stored bytes; opening does not generate an archive. */
async function osLibrarySnapshot(name:string){
 osLabGuard(name);const raw=await osLabRead(name),wire=await validateOsSnapshot(raw),base=wire.base;
 const {projectOsLibrary}=await import('../domain/osLibrary.ts');
 return {rows:projectOsLibrary(base,wire.index),base};
}
export async function readOsLibraryLab(name:string){return (await osLibrarySnapshot(name)).rows}
export async function resolveOsLibraryLab(name:string,reviewed:import('../domain/osLibrary.ts').LibraryRow){
 const input=structuredClone(reviewed),s=await osLibrarySnapshot(name),{resolveLibraryRow}=await import('../domain/osLibrary.ts'),row=resolveLibraryRow(s.rows,input);
 const entry=archiveEntries(s.base).find(x=>x.id===row.id)?.entry,current=s.base.base.documents.find(d=>d.id===row.documentId);
 if(!entry||!current)throw Error('Archive indisponible');
 return {row,entry,current,company:s.base.base.company};
}

export async function readOsTimelineLab(name:string,scope:import('../domain/osReminderRegistry.ts').ReminderTarget){
 osLabGuard(name);const owned=structuredClone(scope),raw=await osLabRead(name),wire=await validateOsSnapshot(raw),base=wire.base;
 const {projectOsTimeline}=await import('../domain/osTimeline.ts');
 return projectOsTimeline(base,wire.reminders,wire.index,owned);
}

/** Impact is derived from the same immutable snapshot and merge plan as the reviewed CAS token. */
export async function reviewOsBackupImpactLab(name:string,bytes:Uint8Array,password:string){
 assert(!extensionLabTarget(name),'Ancien chemin V16 interdit en DB18');osLabGuard(name);const p=await planOsRestore(await osLabRead(name),new Uint8Array(bytes),password);
 const local=(await parseArchiveBackup(p.local.core.archive)).base,incoming=(await parseArchiveBackup(p.incoming.core.archive)).base;
 const impact=reviewUnifiedBackupRestore(local,incoming);if(!impact.ok)throw Error(impact.reason);
 const counts=(w:OsWire)=>({pdf:w.core.archive.archives.length,simulations:w.core.simulations.simulations.length,versions:w.core.simulations.simulations.reduce((n,s)=>n+s.versions.length,0),events:w.reminders.revision});
 const review=await osReviewFrom(name,p);
 return {review,impact,local:counts(p.local),next:counts(p.next),changed:review.localToken!==review.nextToken};
}
export async function osBackupContentToken(w:OsWire){return osRestoreToken(w)}

// OS-06B2b1: isolated DB18 qualification. Never a commercial writer, no production entrypoint.
const CUSTOM_STORE='osCustomFields',CUSTOM_KEY='registry-v1';
type ExtensionWire=import('./extensionBackup.ts').ExtensionBackupWire;
type ExtensionCommand=import('../domain/osCustomRegistry.ts').CustomCommand;
const COMPANY_BINDING_STORE='osCompanyBinding',COMPANY_BINDING_KEY='identity-v1';
const companyIdFor=(name:string)=>name.startsWith(COMPANY_DB_PREFIX)?assertCompanyBinding(name.slice(COMPANY_DB_PREFIX.length),name.slice(COMPANY_DB_PREFIX.length)):null;
function assertBoundRaw(name:string,raw:Raw){const id=companyIdFor(name);if(id){assert(raw[COMPANY_BINDING_STORE]?.length===1&&raw[COMPANY_BINDING_STORE][0][0]===COMPANY_BINDING_KEY,'Marqueur société absent');assertCompanyBinding(id,raw[COMPANY_BINDING_STORE][0][1])}else assert(!Object.hasOwn(raw,COMPANY_BINDING_STORE),'Marqueur société inattendu');}
const unboundOnly=(name:string)=>assert(!companyIdFor(name),'Une copie V18 liée à la société est requise');
function extensionOverhead(raw:Raw){
 if(!Object.hasOwn(raw,CUSTOM_STORE))return 0;
 assert(raw[CUSTOM_STORE].length===1&&raw[CUSTOM_STORE][0][0]===CUSTOM_KEY,'Registre personnalisé absent ou inconnu');
 const original=raw[CUSTOM_STORE][0][1],custom=parseCustomRegistry(original);
 const enc=new TextEncoder(),size=(v:unknown)=>enc.encode(JSON.stringify({version:17,core:null,custom:v})).length-4;
 const binding=raw[COMPANY_BINDING_STORE]?.[0]?.[1],company=binding===undefined?0:enc.encode(JSON.stringify({version:18,companyId:assertCompanyBinding(binding,binding),core:null})).length-4;
 return Math.max(size(original),size(custom))+company;
}
function assertExtensionRawBudget(raw:Raw){
 assert(Object.hasOwn(raw,CUSTOM_STORE),'Registre personnalisé absent');
 assert(raw[SC_STORE]?.length===1&&raw[SC_STORE][0][0]===SC_KEY&&raw[OS_STORE]?.length===1&&raw[OS_STORE][0][0]===OS_KEY,'Registre historique invalide');
 const sc=parseSimulationRegistry(raw[SC_STORE][0][1]),reminders=parseReminderRegistry(raw[OS_STORE][0][1]);
 assertOsSnapshotBudget(baseOf(raw),rowsOf(raw),sc,reminders,ARCHIVE_WIRE_LIMIT-extensionOverhead(raw));
}
function extensionLabGuard(name:string){
 assert(extensionLabTarget(name),'DB18 laboratoire isolé requis');
}
function extensionSchema(tx:IDBTransaction,version:17|18){
 const keys:Record<string,string|null>={...STORE_KEYS,[STORE]:null,[SC_STORE]:null,[OS_STORE]:null,...(version===18?{[CUSTOM_STORE]:null,...(companyIdFor(tx.db.name)?{[COMPANY_BINDING_STORE]:null}:{})}:{})};
 assert(tx.db.version===version&&tx.db.objectStoreNames.length===Object.keys(keys).length&&Object.entries(keys).every(([n,k])=>tx.db.objectStoreNames.contains(n)&&tx.objectStore(n).keyPath===k&&!tx.objectStore(n).autoIncrement&&tx.objectStore(n).indexNames.length===0),'Schéma DB18 incompatible');
}
async function extensionOpen(name:string,version:17|18,allowPending=false){
 extensionLabGuard(name);assert(typeof indexedDB.databases==='function','Présence base non vérifiable');
 const id=companyIdFor(name);if(id){const catalog=await readLocalCompanyCatalogLab();assert(version===18&&catalog.companies.some(c=>c.id===id&&(c.state==='READY'||allowPending&&c.state==='PENDING')),'Société non admise')}
 assert((await indexedDB.databases()).some(d=>d.name===name&&d.version===version),'Version DB incompatible');
 return new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open(name);let stopped=false;req.onblocked=()=>{stopped=true;reject(Error('Base bloquée'))};req.onerror=()=>reject(req.error);req.onupgradeneeded=()=>req.transaction?.abort();req.onsuccess=()=>{const db=req.result;if(stopped||db.version!==version){db.close();reject(Error('Version modifiée'));return}db.onversionchange=()=>db.close();resolve(db)}});
}
async function extensionTransaction<T>(name:string,version:17|18,mode:IDBTransactionMode,fn:(tx:IDBTransaction,raw:Raw,set:(value:T)=>void,fail:(e:unknown)=>void)=>void,allowPending=false){
 const release=await companyWorkspaceFence.enter(name,readLocalCompanyCatalogLab);
 try{const db=await extensionOpen(name,version,allowPending);
 try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction(Array.from(db.objectStoreNames),mode);let value:T,cause:unknown;const fail=(e:unknown)=>{cause=e;try{tx.abort()}catch{}};
 tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(cause??tx.error??Error('Transaction DB18 annulée'));
 try{extensionSchema(tx,version);collect(tx,raw=>{assertBoundRaw(name,raw);let submitted=false;fn(tx,raw,v=>{if(submitted){fail(Error('Transaction terminée plusieurs fois'));return}submitted=true;if(mode==='readwrite'&&companyIdFor(name)){collect(tx,after=>{assertBoundRaw(name,after);assert(same(raw[COMPANY_BINDING_STORE],after[COMPANY_BINDING_STORE]),'Identité société immuable');assertExtensionRawBudget(after);value=v},fail)}else value=v},fail)},fail)}catch(e){fail(e)}})}finally{db.close()}}finally{release()}
}
const extensionRaw=(name:string,version:17|18,allowPending=false)=>extensionTransaction<Raw>(name,version,'readonly',(_tx,raw,set)=>set(raw),allowPending);
async function extensionWire(raw:Raw):Promise<ExtensionWire>{
 const {parseExtensionBackup}=await import('./extensionBackup.ts');
 assert(raw[CUSTOM_STORE]?.length===1&&raw[CUSTOM_STORE][0][0]===CUSTOM_KEY,'Registre personnalisé absent ou inconnu');
 await validateOsSnapshot(raw);
 return parseExtensionBackup({version:17,core:await osLabWire(raw),custom:raw[CUSTOM_STORE][0][1]});
}
async function extensionCreate(name:string,core:OsWire,custom?:ExtensionWire['custom'],injectAbort=false,binding?:string){
 extensionLabGuard(name);const id=companyIdFor(name);if(id){assertCompanyBinding(id,binding);assert(custom!==undefined,'Registre société requis');const catalog=await readLocalCompanyCatalogLab();assert(catalog.companies.some(c=>c.id===id&&c.state==='PENDING'),'Réservation requise');await parseCompanyBackup({version:18,companyId:id,core:{version:17,core,custom}})}else assert(binding===undefined,'Identité société inattendue');assert(!(await indexedDB.databases()).some(d=>d.name===name&&d.version!==0),'Destination déjà présente');
 const parsed=await parseArchiveBackup(core.core.archive),incoming=await admit(core.core.archive,true),staged=await stage(incoming.base),archive=await archiveBackupWire(baseOf(staged),parsed.archives);
 assert(archiveWireContent(archive)===archiveWireContent(core.core.archive),'Restauration historique différente');
 const {parseOsBackup}=await import('./osBackup.ts');const next=await parseOsBackup({...core,core:{...core.core,archive}});
 if(custom!==undefined){const {parseExtensionBackup}=await import('./extensionBackup.ts');await parseExtensionBackup({version:17,core:next,custom})}
 const version=custom===undefined?17:18;
 await new Promise<void>((resolve,reject)=>{const req=indexedDB.open(name,version);let stopped=false,created=false,cause:unknown;
 req.onblocked=()=>{stopped=true;reject(Error('Initialisation bloquée'))};req.onerror=()=>reject(cause??req.error);
 req.onupgradeneeded=e=>{const tx=req.transaction!;try{
 assert(!stopped&&e.oldVersion===0&&req.result.objectStoreNames.length===0,'Destination déjà présente');
 for(const [n,k] of Object.entries(STORE_KEYS))req.result.createObjectStore(n,k?{keyPath:k}:undefined);
 req.result.createObjectStore(STORE);req.result.createObjectStore(SC_STORE);req.result.createObjectStore(OS_STORE);writeCore(tx,staged,false);
 for(const row of parsed.archives)tx.objectStore(STORE).add(row,row.id);
 tx.objectStore('settings').add(archive.index,INDEX);tx.objectStore(SC_STORE).add(next.core.simulations,SC_KEY);tx.objectStore(OS_STORE).add(next.reminders,OS_KEY);
 if(custom!==undefined)req.result.createObjectStore(CUSTOM_STORE).add(custom,CUSTOM_KEY);
 if(id)req.result.createObjectStore(COMPANY_BINDING_STORE).add(id,COMPANY_BINDING_KEY);
 if(injectAbort)throw Error('Annulation initialisation DB18');created=true
 }catch(err){cause=err;tx.abort()}};
 req.onsuccess=()=>{req.result.close();if(!created||stopped)reject(Error('Destination déjà présente'));else resolve()}
 });
 const raw=await extensionRaw(name,version,!!id);await validateOsSnapshot(raw);
 if(custom!==undefined){const actual=await extensionWire(raw);assert(osContent(actual.core)===osContent(core)&&same(actual.custom,custom),'Reprise V17 différente')}
 else assert(osContent(await osLabWire(raw))===osContent(core),'Reprise V16 différente');
}
export async function initializeExtensionFixture17(name:string,bytes:Uint8Array,password:string){
 extensionLabGuard(name);const {decryptOsBackup}=await import('./encryptedBackup.ts');await extensionCreate(name,await decryptOsBackup(bytes,password));
}
export async function recoverExtensionLab(name:string,bytes:Uint8Array,password:string,injectAbort=false){
 extensionLabGuard(name);const {decryptExtensionBackup}=await import('./encryptedBackup.ts');const next=await decryptExtensionBackup(bytes,password);await extensionCreate(name,next.core,next.custom,injectAbort);
}
async function extensionReview(name:string,raw:Raw){
 await validateOsSnapshot(raw);const core=await osLabWire(raw);
 const {[STORE]:pdf,...other}=raw;
 // Validated PDF SHA and metadata bind bytes; every other raw row is included.
 const token=await sha256(new TextEncoder().encode(recordSnapshot([name,other,pdf.map(([k,v])=>[k,archiveMeta(v as PdfArchive)])])));
 return {core,token};
}
export async function reviewExtensionMigrationLab(name:string){
 unboundOnly(name); const {core,token}=await extensionReview(name,await extensionRaw(name,17));return {version:17 as const,name,token,core};
}
export async function migrateExtensionLab(name:string,review:{version:number;name:string;token:string},bytes:Uint8Array,password:string,injectAbort=false){
 extensionLabGuard(name);unboundOnly(name);const owned=structuredClone(review),raw=await extensionRaw(name,17),actual=await extensionReview(name,raw);
 assert(owned.version===17&&owned.name===name&&owned.token===actual.token,'Revue DB18 obsolète');
 const {decryptOsBackup}=await import('./encryptedBackup.ts'),{upgradeV16ExtensionBackup}=await import('./extensionBackup.ts');
 const incoming=await decryptOsBackup(bytes,password);assert(osContent(incoming)===osContent(actual.core),'Copie V16 différente');
 const next=await upgradeV16ExtensionBackup(actual.core);
 await new Promise<void>((resolve,reject)=>{const req=indexedDB.open(name,18);let stopped=false,changed=false,cause:unknown;
 req.onblocked=()=>{stopped=true;reject(Error('Migration DB18 bloquée'))};req.onerror=()=>reject(cause??req.error);
 req.onupgradeneeded=e=>{const tx=req.transaction!,fail=(err:unknown)=>{cause=err;tx.abort()};try{
 assert(!stopped&&e.oldVersion===17&&!req.result.objectStoreNames.contains(CUSTOM_STORE),'Migration DB18 incompatible');
 // db.version is already 18 in versionchange, so validate the old store set explicitly.
 const keys:Record<string,string|null>={...STORE_KEYS,[STORE]:null,[SC_STORE]:null,[OS_STORE]:null};
 assert(tx.objectStoreNames.length===Object.keys(keys).length&&Object.entries(keys).every(([n,k])=>tx.objectStoreNames.contains(n)&&tx.objectStore(n).keyPath===k),'Schéma source invalide');
 collect(tx,current=>{assert(rawSame(current,raw),'Base modifiée depuis la revue DB18');req.result.createObjectStore(CUSTOM_STORE).add(next.custom,CUSTOM_KEY);if(injectAbort)throw Error('Annulation DB18');changed=true},fail)
 }catch(err){fail(err)}};
 req.onsuccess=()=>{req.result.close();if(stopped||!changed)reject(Error('Migration DB18 concurrente'));else resolve()}
 });
 const after=await extensionRaw(name,18),{[CUSTOM_STORE]:_,...retained}=after;assert(rawSame(raw,retained),'Historique DB17 modifié');
 return extensionWire(after);
}
export async function exportExtensionLab(name:string){unboundOnly(name);return extensionWire(await extensionRaw(name,18))}
export async function readExtensionTargetsLab(name:string){
 const raw=await extensionRaw(name,18),wire=await validateOsSnapshot(raw);await extensionWire(raw);
 const base=wire.base.base;
 return {activity:base.business?.profile.activity??null,contacts:base.clients.map(c=>({kind:'CONTACT' as const,id:c.id,createdAt:c.createdAt})),projectsEnabled:base.projects?.enabled===true};
}
export async function mutateExtensionLab(name:string,expected:number,command:ExtensionCommand,now:string,injectAbort=false){
 extensionLabGuard(name);const owned=structuredClone(command),raw=await extensionRaw(name,18),local=await extensionWire(raw),validated=await validateOsSnapshot(raw),base=validated.base.base;
 const projects=base.projects?.state??{version:1,revision:0,projects:[],links:[]};
 const {buildOsObjectIndex}=await import('../domain/osContext.ts'),{applyCustomCommand}=await import('../domain/osCustomRegistry.ts'),{parseExtensionBackup}=await import('./extensionBackup.ts');
 const objects=buildOsObjectIndex({clients:base.clients,documents:base.documents,projects}),identities=new Map<string,string>([...base.clients.map(c=>[JSON.stringify(['CONTACT',c.id]),c.createdAt] as const),...projects.projects.map(p=>[JSON.stringify(['PROJECT',p.id]),p.createdAt] as const)]);
 const custom=applyCustomCommand(local.custom,expected,owned,base.business?.profile.activity??null,base.projects?.enabled===true,objects,identities,now);
 await parseExtensionBackup({...local,custom});
 await extensionTransaction<void>(name,18,'readwrite',(tx,current,set)=>{assert(rawSame(raw,current),'Données modifiées depuis la revue DB18');tx.objectStore(CUSTOM_STORE).put(custom,CUSTOM_KEY);if(injectAbort)throw Error('Annulation écriture DB18');set(undefined)});
 return custom;
}
export async function restoreExtensionRegistryLab(name:string,expected:number,bytes:Uint8Array,password:string,injectAbort=false){
 extensionLabGuard(name);unboundOnly(name);const raw=await extensionRaw(name,18),local=await extensionWire(raw),{decryptExtensionBackup}=await import('./encryptedBackup.ts'),{admitCustomRestore}=await import('../domain/osCustomRegistry.ts'),{parseExtensionBackup}=await import('./extensionBackup.ts');
 const incoming=await decryptExtensionBackup(bytes,password);
 assert(expected===local.custom.revision&&osContent(local.core)===osContent(incoming.core),'Restauration DB18 différente ou obsolète');
 const custom=admitCustomRestore(local.custom,incoming.custom);await parseExtensionBackup({...local,custom});
 await extensionTransaction<void>(name,18,'readwrite',(tx,current,set)=>{assert(rawSame(raw,current),'Données modifiées depuis la revue DB18');tx.objectStore(CUSTOM_STORE).put(custom,CUSTOM_KEY);if(injectAbort)throw Error('Annulation restauration DB18');set(undefined)});
 return custom;
}

export async function recoverV16AsExtensionLab(name:string,bytes:Uint8Array,password:string){
 extensionLabGuard(name);const {decryptOsBackup}=await import('./encryptedBackup.ts'),{upgradeV16ExtensionBackup}=await import('./extensionBackup.ts');const next=await upgradeV16ExtensionBackup(await decryptOsBackup(bytes,password));await extensionCreate(name,next.core,next.custom);
}

type ExtensionRestoreReview={destination:string;localToken:string;incomingToken:string;nextToken:string};
export async function extensionContentToken(w:ExtensionWire){return sha256(new TextEncoder().encode(recordSnapshot([osContent(w.core),w.custom])))}
async function planExtensionRestore(raw:Raw,bytes:Uint8Array,password:string,binding?:string){
 const {decryptExtensionBackup,decryptCompanyBackup}=await import('./encryptedBackup.ts'),{parseExtensionBackup}=await import('./extensionBackup.ts'),{admitReminderRestore}=await import('../domain/osReminderRegistry.ts');
 const local=await extensionWire(raw),incoming=binding?(await admitCompanyBackup(await decryptCompanyBackup(bytes,password),binding)).core:await decryptExtensionBackup(bytes,password),custom=admitCustomRestore(local.custom,incoming.custom),reminders=admitReminderRestore(local.core.reminders,incoming.core.reminders);
 const {next:core,plan}=await planSimulationRestore(raw,incoming.core.core);
 const next=await parseExtensionBackup({version:17,core:{version:16,core,reminders},custom});
 if(binding)await parseCompanyBackup({version:18,companyId:binding,core:next});return {local,incoming,next,plan};
}
async function extensionReviewRestore(name:string,p:Awaited<ReturnType<typeof planExtensionRestore>>):Promise<ExtensionRestoreReview>{
 return {destination:name,localToken:await extensionContentToken(p.local),incomingToken:await extensionContentToken(p.incoming),nextToken:await extensionContentToken(p.next)};
}
export async function reviewExtensionRestoreLab(name:string,bytes:Uint8Array,password:string){unboundOnly(name);return reviewBoundExtensionRestore(name,bytes,password)}
async function reviewBoundExtensionRestore(name:string,bytes:Uint8Array,password:string,binding?:string){
 extensionLabGuard(name);const p=await planExtensionRestore(await extensionRaw(name,18),new Uint8Array(bytes),password,binding);
 const impact=reviewUnifiedBackupRestore((await parseArchiveBackup(p.local.core.core.archive)).base,(await parseArchiveBackup(p.incoming.core.core.archive)).base);
 if(!impact.ok)throw Error(impact.reason);
 const review=await extensionReviewRestore(name,p),counts=(w:ExtensionWire)=>({pdf:w.core.core.archive.archives.length,simulations:w.core.core.simulations.simulations.length,versions:w.core.core.simulations.simulations.reduce((n,s)=>n+s.versions.length,0),events:w.core.reminders.revision});
 return {review,impact,local:counts(p.local),next:counts(p.next),changed:review.localToken!==review.nextToken,localRevision:p.local.custom.revision,nextRevision:p.next.custom.revision};
}
export async function restoreExtensionLab(name:string,bytes:Uint8Array,password:string,review:ExtensionRestoreReview,injectAbort=false){unboundOnly(name);return restoreBoundExtension(name,bytes,password,review,injectAbort)}
async function restoreBoundExtension(name:string,bytes:Uint8Array,password:string,review:ExtensionRestoreReview,injectAbort=false,binding?:string){
 extensionLabGuard(name);const owned=structuredClone(review),raw=await extensionRaw(name,18),p=await planExtensionRestore(raw,new Uint8Array(bytes),password,binding);
 assert(same(owned,await extensionReviewRestore(name,p)),'Revue restauration V17 obsolète');
 await extensionTransaction<void>(name,18,'readwrite',(tx,current,set)=>{assert(rawSame(current,raw),'Données locales modifiées depuis la revue V17');
 writeCore(tx,p.plan.staged,true);for(const row of p.plan.added)tx.objectStore(STORE).add(row,row.id);
 tx.objectStore('settings').add(p.next.core.core.archive.index,INDEX);tx.objectStore(SC_STORE).put(p.next.core.core.simulations,SC_KEY);tx.objectStore(OS_STORE).put(p.next.core.reminders,OS_KEY);tx.objectStore(CUSTOM_STORE).put(p.next.custom,CUSTOM_KEY);
 if(injectAbort)throw Error('Annulation restauration V17');set(undefined)
 });
 return p.next;
}

/** Contextual projection from one admitted DB18 snapshot. Never returns another object's values. */
export async function readExtensionWorkspaceLab(name:string,target?:import('../domain/osReminderRegistry.ts').ReminderTarget){
 extensionLabGuard(name);const owned=target?structuredClone(target):undefined,raw=await extensionRaw(name,18),wire=await extensionWire(raw),base=(await validateOsSnapshot(raw)).base.base;
 const activity=base.business?.profile.activity??null,projects=base.projects?.state??{version:1,revision:0,projects:[],links:[]};
 const configurations=wire.custom.events.flatMap(e=>e.kind==='INSTALL'?[e.configuration]:[]);
 const {buildOsObjectIndex,resolveOsObject}=await import('../domain/osContext.ts'),{customValuesFor}=await import('../domain/osCustomRegistry.ts');
 if(!owned)return {revision:wire.custom.revision,activity,configurations,values:[],canWrite:activity!==null};
 const identities=new Map<string,string>([...base.clients.map(c=>[JSON.stringify(['CONTACT',c.id]),c.createdAt] as const),...projects.projects.map(p=>[JSON.stringify(['PROJECT',p.id]),p.createdAt] as const)]);
 const object=resolveOsObject(buildOsObjectIndex({clients:base.clients,documents:base.documents,projects}),owned);
 assert(object&&identities.get(JSON.stringify([owned.kind,owned.id]))===owned.createdAt,'Fiche absente ou identité modifiée');
 const module=owned.kind==='CONTACT'?'contacts':'projects';
 const values=customValuesFor(wire.custom,owned,identities);
 return {revision:wire.custom.revision,activity,configurations:configurations.filter(c=>c.modules.some(m=>m.module===module)&&(c.activity===activity||values.some(v=>v.configurationId===c.id))),values,canWrite:activity!==null&&!object?.archived&&(owned.kind==='CONTACT'||base.projects?.enabled===true)};
}

/** C2 laboratory provisioning. Crash after DB creation leaves PENDING; exact authenticated retry can complete admission. */
export async function provisionCompanyLab(id:string,expected:number,format:16|17|18,bytes:Uint8Array,password:string,ack:unknown,at:string,injectAbort=false){
 const name=companyDatabase(id);extensionLabGuard(name);const catalog=await readLocalCompanyCatalogLab(),row=catalog.companies.find(c=>c.id===id);
 assert(ack===true&&catalog.revision===expected&&row?.state==='PENDING','Réservation société obsolète');
 const {decryptCompanyBackup,decryptExtensionBackup,decryptOsBackup}=await import('./encryptedBackup.ts'),{upgradeV16ExtensionBackup}=await import('./extensionBackup.ts');
 let bound;
 if(format===18){assert(row?.origin==='BOUND_BACKUP','Origine sauvegarde liée requise');bound=await admitCompanyBackup(await decryptCompanyBackup(bytes,password),id)}
 else {assert(row?.origin==='LEGACY_DEVICE'&&(format===16||format===17)&&catalog.companies.length===1,'Adoption historique explicite requise avant les autres sociétés');assert(!(await indexedDB.databases()).some(d=>d.name?.startsWith(COMPANY_DB_PREFIX)&&d.name!==name),'Partitions existantes : récupération V18 obligatoire');const core=format===16?await upgradeV16ExtensionBackup(await decryptOsBackup(bytes,password)):await decryptExtensionBackup(bytes,password);bound=await bindLegacyCompanyBackup(core,catalog,id,true)}
 const exists=(await indexedDB.databases()).some(d=>d.name===name&&d.version!==0);
 if(!exists)await extensionCreate(name,bound.core.core,bound.core.custom,injectAbort,id);
 const actual=await extensionWire(await extensionRaw(name,18,true));
 assert(await extensionContentToken(actual)===await extensionContentToken(bound.core),'Reprise société différente : aucun écrasement');
 return mutateCompanyCatalogLab(expected,{kind:'MARK_READY',id,database:name},true,at);
}
export async function admitCompanySelectionLab(id:string,session:string,epoch:number,ack:unknown){
 const selection=selectLocalCompany(await readLocalCompanyCatalogLab(),id,session,epoch,ack);
 await extensionWire(await extensionRaw(selection.database,18));return selection;
}
async function verifyCompanySelectionLab(reviewed:CompanySelection,live:CompanySelection){return assertCompanySelection(await readLocalCompanyCatalogLab(),reviewed,live)}
export async function exportCompanyLab(reviewed:CompanySelection,live:CompanySelection){
 const s=await verifyCompanySelectionLab(reviewed,live),core=await extensionWire(await extensionRaw(s.database,18));
 await verifyCompanySelectionLab(s,live);return parseCompanyBackup({version:18,companyId:s.companyId,core});
}
export async function reviewCompanyRestoreLab(reviewed:CompanySelection,live:CompanySelection,bytes:Uint8Array,password:string){
 const s=await verifyCompanySelectionLab(reviewed,live);const result=await reviewBoundExtensionRestore(s.database,bytes,password,s.companyId);
 await verifyCompanySelectionLab(s,live);return {selection:s,result};
}
export async function restoreCompanyLab(reviewed:Awaited<ReturnType<typeof reviewCompanyRestoreLab>>,live:CompanySelection,bytes:Uint8Array,password:string,ack:unknown,injectAbort=false){
 assert(ack===true,'Confirmation de restauration requise');const owned=structuredClone(reviewed),s=await verifyCompanySelectionLab(owned.selection,live);
 return restoreBoundExtension(s.database,bytes,password,owned.result.review,injectAbort,s.companyId);
}

/** Blank creation is deterministic from the reserved date, never copies another company's identity or records.
 * After an interrupted catalog commit, only an exact matching empty partition can complete. */
export async function createBlankCompanyLab(id:string,expected:number,ack:unknown,at:string,interrupt:'NONE'|'DB_ABORT'|'AFTER_DB'='NONE'){
 const name=companyDatabase(id);extensionLabGuard(name);const catalog=await readLocalCompanyCatalogLab(),row=catalog.companies.find(c=>c.id===id);
 assert(ack===true&&catalog.revision===expected&&row?.state==='PENDING'&&row.origin==='NEW'&&Number.isFinite(Date.parse(at))&&new Date(at).toISOString()===at&&at>=row.createdAt,'Création société non confirmée ou obsolète');
 if(!row)throw Error('Réservation absente');
 assert(['NONE','DB_ABORT','AFTER_DB'].includes(interrupt),'Interruption inconnue');
 const {defaultCompany}=await import('../domain/documents.ts'),{databaseBackup,parseBackup}=await import('./backup.ts'),{readUnifiedVersionRegistry}=await import('../domain/documentVersionRegistry.ts'),{emptySimulationRegistry}=await import('../domain/smartCalculator/registry.ts'),{emptyReminderRegistry}=await import('../domain/osReminderRegistry.ts'),{emptyCustomRegistry}=await import('../domain/osCustomRegistry.ts');
 const base=parseBackup(databaseBackup({version:3,exportedAt:row.createdAt,company:defaultCompany(new Date(row.createdAt).getUTCFullYear()),documents:[],clients:[],catalog:[],counters:[]},18));
 const archive=await archiveBackupWire({base,versions:readUnifiedVersionRegistry(undefined,[],undefined)},[]);
 const bound=await parseCompanyBackup({version:18,companyId:id,core:{version:17,core:{version:16,core:{version:15,archive,simulations:emptySimulationRegistry()},reminders:emptyReminderRegistry()},custom:emptyCustomRegistry()}});
 if(!(await indexedDB.databases()).some(d=>d.name===name&&d.version!==0))await extensionCreate(name,bound.core.core,bound.core.custom,interrupt==='DB_ABORT',id);
 const actual=await extensionWire(await extensionRaw(name,18,true));assert(await extensionContentToken(actual)===await extensionContentToken(bound.core),'Partition non vierge ou différente : aucun écrasement');
 if(interrupt==='AFTER_DB')throw Error('Interruption après création DB, catalogue PENDING');
 return mutateCompanyCatalogLab(expected,{kind:'MARK_READY',id,database:name},true,at);
}

/** Explicit catalog recovery from an authenticated V18. Existing DB must match exactly.
 * No deletion, no re-labeling of the authenticated UUID, no implicit merge.
 * A failed or interrupted verification leaves PENDING, never READY. */
export async function recoverCompanyCatalogEntryLab(id:string,label:string,expected:number,bytes:Uint8Array,password:string,ack:unknown,at:string){
 const name=companyDatabase(id);extensionLabGuard(name);assert(ack===true,'Confirmation société requise');
 const owned=new Uint8Array(bytes),{decryptCompanyBackup}=await import('./encryptedBackup.ts');
 await admitCompanyBackup(await decryptCompanyBackup(owned,password),id);
 let catalog=await readLocalCompanyCatalogLab();assert(catalog.revision===expected,'Catalogue obsolète');
 const existing=catalog.companies.find(c=>c.id===id);
 if(existing){assert(existing.state==='PENDING'&&existing.origin==='BOUND_BACKUP'&&existing.label===label,'Société déjà enregistrée ou réservation différente')}
 else catalog=await mutateCompanyCatalogLab(expected,{kind:'RESERVE',id,label,origin:'BOUND_BACKUP'},true,at);
 return provisionCompanyLab(id,catalog.revision,18,owned,password,true,at);
}

/** First historical adoption: authenticate before reserving, allow explicit retry of the same pending entry only. */
export async function adoptLegacyCompanyFromCopyLab(id:string,label:string,expected:number,format:16|17,bytes:Uint8Array,password:string,ack:unknown,at:string){
 const name=companyDatabase(id);extensionLabGuard(name);assert(ack===true&&(format===16||format===17),'Adoption historique non confirmée');
 const owned=new Uint8Array(bytes),{decryptOsBackup,decryptExtensionBackup}=await import('./encryptedBackup.ts');
 if(format===16)await decryptOsBackup(owned,password);else await decryptExtensionBackup(owned,password);
 let catalog=await readLocalCompanyCatalogLab();assert(catalog.revision===expected,'Catalogue obsolète');
 const pending=catalog.companies.find(c=>c.id===id);
 if(pending)assert(catalog.companies.length===1&&pending.origin==='LEGACY_DEVICE'&&pending.state==='PENDING'&&pending.label===label,'Réservation historique différente');
 else{assert(catalog.companies.length===0,'Adoption historique déjà indisponible');catalog=await mutateCompanyCatalogLab(expected,{kind:'RESERVE',id,label,origin:'LEGACY_DEVICE'},true,at)}
 return provisionCompanyLab(id,catalog.revision,format,owned,password,true,at);
}
