import {scReleaseTarget} from './simulationReleaseScope.ts';
// Isolated successor writer: all legacy business operations use existing history guards.
import {DocumentVersionLabRepository} from './documentVersionRepository.ts';
import {STORE_KEYS} from './repository.ts';
import {openSimulationLab,simulationBusinessTransaction} from './archiveRepository.ts';
import {ARCHIVE_WIRE_LIMIT} from './archiveBackup.ts';
export class SimulationLabRepository extends DocumentVersionLabRepository{
 constructor(name:string,private readonly budget=ARCHIVE_WIRE_LIMIT){super(name);if(!name.startsWith('factea-docu-lab-u3c-sc16-')&&!scReleaseTarget(name))throw Error('SC qualification isolée requise');}
 protected override get documentSchemaVersion(){return 16}
 override open(){return openSimulationLab(this.name)}
 override transaction<T>(names:(keyof typeof STORE_KEYS)[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
  if(names.some(n=>!Object.hasOwn(STORE_KEYS,n)))return Promise.reject(Error('Commande métier SC incompatible'));
  return simulationBusinessTransaction<T>(this.name,mode,fn,this.budget);
 }
}
