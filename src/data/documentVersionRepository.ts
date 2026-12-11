import {osCommercialRehearsalTarget} from './osQualificationScope.ts';
import {archiveTarget} from './archiveCandidate.ts';
import {Repository,STORE_KEYS} from './repository.ts';
import {DOCUMENT_VERSION_DB,DOCUMENT_VERSION_KEY} from './documentVersionBackup.ts';
import {INVOICE_REVISIONS_KEY} from './invoiceRevisionRepository.ts';
import {readInvoiceRevisionRegistry} from '../domain/invoiceRevisionRegistry.ts';
import type {InvoiceRevisionRegistry} from '../domain/invoiceRevisionRegistry.ts';
import {readUnifiedVersionRegistry,unifiedVersionHead,registerIssuedVersion,appendUnifiedVersion,mergeUnifiedVersionRegistries} from '../domain/documentVersionRegistry.ts';
import type {UnifiedVersionRegistry} from '../domain/documentVersionRegistry.ts';
import type {ContinuationRequest} from '../domain/documentVersionContinuation.ts';
import type {CommercialDocument,Company,Counter} from '../domain/types.ts';
import {showDate} from '../domain/documents.ts';
import {defaultPresentation} from '../domain/presentation.ts';
import {assertProformaGraph} from '../domain/proformaGraph.ts';
import {proformaCompany,hasProformaNumbering} from '../domain/proforma.ts';
import {recordSnapshot} from './reviewedRecord.ts';

export type VersionWorkspace={documents:CommercialDocument[];legacy:InvoiceRevisionRegistry;versions:UnifiedVersionRegistry};
type Fail=(e:unknown)=>void;
function read(tx:IDBTransaction,done:(w:VersionWorkspace)=>void,fail:Fail,version:number){
 const settings=tx.objectStore('settings'),a=tx.objectStore('documents').getAll(),b=settings.get(INVOICE_REVISIONS_KEY),c=settings.get(DOCUMENT_VERSION_KEY);let pending=3;
 const finish=()=>{if(--pending)return;try{
  if(tx.db.version!==version||c.result===undefined)throw Error('Registre DB14 absent');
  const documents=a.result as CommercialDocument[],legacy=readInvoiceRevisionRegistry(b.result,documents);
  done({documents,legacy,versions:readUnifiedVersionRegistry(c.result,documents,legacy)});
 }catch(e){fail(e)}};
 a.onsuccess=finish;b.onsuccess=finish;c.onsuccess=finish;
}
/** U1b3b sandbox only. Not reachable from production UI or release initialization. */
export class DocumentVersionLabRepository extends Repository{
 protected get documentSchemaVersion():number{return DOCUMENT_VERSION_DB}
 constructor(name:string){if(!name.startsWith('factea-docu-lab-')&&!archiveTarget(name)&&!osCommercialRehearsalTarget(name))throw Error('Base de qualification isolée requise');super(name)}
 override open():Promise<IDBDatabase>{if(archiveTarget(this.name)||osCommercialRehearsalTarget(this.name))return Promise.reject(Error('Migration revue obligatoire'));return new Promise((resolve,reject)=>{
  const req=indexedDB.open(this.name,DOCUMENT_VERSION_DB);let stopped=false;
  const stop=(e:unknown)=>{stopped=true;reject(e)};
  req.onblocked=()=>stop(Error('Mise à niveau bloquée'));
  req.onerror=()=>{if(!stopped)stop(req.error)};
  req.onupgradeneeded=e=>{
   const tx=req.transaction!,db=req.result;
   const fail:Fail=error=>{try{tx.abort()}finally{stop(error)}};
   try{
    if(stopped){tx.abort();return}
    if(e.oldVersion===0){for(const [name,key] of Object.entries(STORE_KEYS))db.createObjectStore(name,key?{keyPath:key}:undefined)}
    else if(e.oldVersion!==13)throw Error('Migrer vers DB13 avant DB14');
    if(db.objectStoreNames.length!==Object.keys(STORE_KEYS).length||Object.entries(STORE_KEYS).some(([n,key])=>!db.objectStoreNames.contains(n)||tx.objectStore(n).keyPath!==key))throw Error('Schéma non reconnu');
    const settings=tx.objectStore('settings'),a=tx.objectStore('documents').getAll(),b=settings.get(INVOICE_REVISIONS_KEY),c=settings.get(DOCUMENT_VERSION_KEY),d=settings.get('company'),f=tx.objectStore('counters').getAll();let pending=5;
    const finish=()=>{if(--pending)return;try{
     const documents=a.result as CommercialDocument[],company=d.result as Company|undefined;
     if(c.result!==undefined)throw Error('Registre DB14 prématuré');
     if(company){if(!hasProformaNumbering(company))throw Error('Numérotation DB13 absente');proformaCompany(company,documents)}
     else if(documents.length)throw Error('Société DB13 absente');
     assertProformaGraph(documents);
     for(const n of f.result as Counter[])if(!/^(DEVIS|FACTURE|BL|BC|PROFORMA):\d{4}$/.test(n.key)||!Number.isSafeInteger(n.last)||n.last<0)throw Error('Compteur invalide');
     const versions=readUnifiedVersionRegistry(undefined,documents,b.result);
     settings.add(versions,DOCUMENT_VERSION_KEY);
    }catch(error){fail(error)}};
    a.onsuccess=finish;b.onsuccess=finish;c.onsuccess=finish;d.onsuccess=finish;f.onsuccess=finish;
   }catch(error){fail(error)}
  };
  req.onsuccess=()=>{const db=req.result;if(stopped){db.close();return}db.onversionchange=()=>db.close();resolve(db)};
 })}
 /** All guarded domain commands must preserve the entire admitted version prefix. */
 override costTransaction<T>(names:(keyof typeof STORE_KEYS)[],fn:(tx:IDBTransaction,set:(value:T)=>void,fail:Fail)=>void):Promise<T>{
  return super.costTransaction<T>(names,(tx,set,fail)=>read(tx,before=>{
   fn(tx,value=>read(tx,after=>{
    const merged=mergeUnifiedVersionRegistries(before.versions,after.versions,before.documents,before.legacy,after.documents,after.legacy,after.documents,after.legacy);
    if(recordSnapshot(merged)!==recordSnapshot(after.versions))throw Error('Historique documentaire supprimé ou tronqué');
    const old=new Map(before.documents.map(d=>[d.id,d]));
    for(const d of after.documents)if(d.status!=='DRAFT'&&(!old.has(d.id)||old.get(d.id)?.status==='DRAFT')&&!after.versions.native.some(c=>c.documentId===d.id))throw Error('Finalisation sans version originale interdite');
    set(value);
   },fail,this.documentSchemaVersion),fail);
  },fail,this.documentSchemaVersion));
 }
 protected override guardVersionGraph(tx:IDBTransaction,done:()=>void,fail:Fail){read(tx,()=>done(),fail,this.documentSchemaVersion)}
 protected override registerFinalizedVersion(tx:IDBTransaction,final:CommercialDocument,company:Company,done:()=>void,fail:Fail){
  read(tx,w=>{const versions=registerIssuedVersion(w.versions,w.documents,w.legacy,final.id,unifiedVersionHead(w.versions),{theme:company.pdfTemplate,options:{...defaultPresentation(),hideDate:!showDate(final)},issuer:final.issuerSnapshot!});tx.objectStore('settings').put(versions,DOCUMENT_VERSION_KEY);done()},fail,this.documentSchemaVersion)
 }
 readVersions(){return this.transaction<VersionWorkspace>(['settings','documents'],'readonly',(tx,set,fail)=>read(tx,set,fail,this.documentSchemaVersion))}
 saveVersion(expected:VersionWorkspace,id:string,request:ContinuationRequest,now=new Date()){
  const source=expected.documents.find(d=>d.id===id);
  if(!source)return Promise.reject(Error('Original absent'));
  const expectedHead=unifiedVersionHead(expected.versions),expectedSource=recordSnapshot(source),expectedLegacy=recordSnapshot(expected.legacy.histories.find(h=>h.documentId===id)),owned=structuredClone(request),time=new Date(now.getTime());
  return this.costTransaction<VersionWorkspace>(['settings','documents'],(tx,set,fail)=>read(tx,current=>{
   const versions=appendUnifiedVersion(current.versions,current.documents,current.legacy,id,expectedHead,expectedSource,expectedLegacy,owned,time);
   tx.objectStore('settings').put(versions,DOCUMENT_VERSION_KEY);set({...current,versions});
  },fail,this.documentSchemaVersion));
 }
}
