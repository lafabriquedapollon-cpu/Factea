import {PES_IPHONE_MODE,pesIphoneTarget} from './pesIphonePreviewScope.ts';
import {extensionLabTarget} from './extensionQualificationScope.ts';
import {osCommercialWriterTarget} from './osQualificationScope.ts';
import {DocumentVersionLabRepository} from './documentVersionRepository.ts';
import {STORE_KEYS} from './repository.ts';
import {openOsBusinessLab,osBusinessTransactionLab} from './archiveRepository.ts';
import {ARCHIVE_WIRE_LIMIT} from './archiveBackup.ts';
/** Laboratory only. All business commands still use historical domain and archive guards. */
export class OsBusinessLabRepository extends DocumentVersionLabRepository{
 constructor(name:string,private readonly budget=ARCHIVE_WIRE_LIMIT){super(name);if(!/^factea-docu-lab-u3c-sc16-os04-[a-z0-9-]{1,80}$/.test(name)&&!osCommercialWriterTarget(name)&&!extensionLabTarget(name))throw Error('Base OS isolée requise')}
 protected override get documentSchemaVersion():number{return extensionLabTarget(this.name)?18:17}
 private pesDraftPermit=false;
 private pesDraftCommand<T>(command:()=>Promise<T>):Promise<T>{if(!PES_IPHONE_MODE)return command();if(!pesIphoneTarget(this.name))return Promise.reject(Error('Preview QA refusée'));this.pesDraftPermit=true;try{return command()}finally{this.pesDraftPermit=false}}
 override async saveDraft(...args:Parameters<DocumentVersionLabRepository['saveDraft']>){const d=args[0];if(PES_IPHONE_MODE&&(!pesIphoneTarget(this.name)||d.type!=='FACTURE'||d.client!=='CLIENT FICTIF PES'||d.clientId||d.clientAddress||d.clientIce||d.clientIfNumber||d.status!=='DRAFT'||d.number||d.payments.length))throw Error('Brouillon fictif requis : CLIENT FICTIF PES, sans identifiants ni adresse');return this.pesDraftCommand(()=>super.saveDraft(...args))}
 override async deleteDraft(...args:Parameters<DocumentVersionLabRepository['deleteDraft']>){return this.pesDraftCommand(()=>super.deleteDraft(...args))}
 override async finalize(...args:Parameters<DocumentVersionLabRepository['finalize']>){if(PES_IPHONE_MODE)throw Error('Finalisation interdite en recette iPhone');return super.finalize(...args)}
 override open(){return openOsBusinessLab(this.name)}
 override transaction<T>(names:(keyof typeof STORE_KEYS)[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
  if(PES_IPHONE_MODE&&(!pesIphoneTarget(this.name)||mode==='readwrite'&&(!this.pesDraftPermit||names.includes('counters')||!names.includes('documents')||!names.includes('clients')||!names.includes('settings'))))return Promise.reject(Error('Écriture hors recette brouillon refusée'));
  if(PES_IPHONE_MODE&&mode==='readwrite')this.pesDraftPermit=false;
  if(names.some(n=>!Object.hasOwn(STORE_KEYS,n)))return Promise.reject(Error('Commande métier OS incompatible'));
  return osBusinessTransactionLab<T>(this.name,mode,fn,this.budget)
 }
}
