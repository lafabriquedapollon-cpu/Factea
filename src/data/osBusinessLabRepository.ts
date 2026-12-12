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
 override open(){return openOsBusinessLab(this.name)}
 override transaction<T>(names:(keyof typeof STORE_KEYS)[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
  if(names.some(n=>!Object.hasOwn(STORE_KEYS,n)))return Promise.reject(Error('Commande métier OS incompatible'));
  return osBusinessTransactionLab<T>(this.name,mode,fn,this.budget)
 }
}
