import {archiveCandidateTarget} from './archiveCandidate.ts';
import {DocumentVersionLabRepository} from './documentVersionRepository.ts';
import {STORE_KEYS} from './repository.ts';
import {archiveBusinessTransaction,openArchiveLab} from './archiveRepository.ts';
import {ARCHIVE_WIRE_LIMIT} from './archiveBackup.ts';
import {RELEASE} from './release.ts';
/** No release activation; only an explicitly initialized DB15 synthetic lab. */
export class ArchiveLabRepository extends DocumentVersionLabRepository{
 constructor(name:string,private readonly budget=ARCHIVE_WIRE_LIMIT){super(name);if(RELEASE||(!name.startsWith('factea-docu-lab-u3c-')&&!archiveCandidateTarget(name)))throw Error('Base archive isolée requise')}
 protected override get documentSchemaVersion(){return 15}
 override open(){return openArchiveLab(this.name)}
 override transaction<T>(names:(keyof typeof STORE_KEYS)[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
  if(names.some(n=>!Object.hasOwn(STORE_KEYS,n)))return Promise.reject(Error('Commande métier archive incompatible'));
  return archiveBusinessTransaction<T>(this.name,mode,fn,this.budget)
 }
}
