import {osCompiledTarget,osAdmissionState} from './osQualificationScope.ts';
import {exportOsLab,reviewOsMigrationLab,migrateOsLab,initializeOsBackupLab} from './archiveRepository.ts';
import {OsBusinessLabRepository} from './osBusinessLabRepository.ts';
const guard=(name:string)=>{if(!osCompiledTarget(name)||typeof indexedDB.databases!=='function')throw Error('Qualification OS non autorisée')};
export async function inspectOsQualification(name:string){
 guard(name);const version=(await indexedDB.databases()).find(d=>d.name===name)?.version,state=osAdmissionState(version);
 if(state==='READY'){try{await exportOsLab(name)}catch{return 'BLOCKED' as const}}
 return state;
}
export async function reviewOsQualificationMigration(name:string){
 guard(name);if(await inspectOsQualification(name)!=='MIGRATE')throw Error('Migration OS non admissible');
 return reviewOsMigrationLab(name);
}
export async function confirmOsQualificationMigration(name:string,review:Parameters<typeof migrateOsLab>[1],bytes:Uint8Array,password:string,acknowledged:unknown){
 guard(name);if(acknowledged!==true||await inspectOsQualification(name)!=='MIGRATE')throw Error('Confirmation de migration OS requise');
 return migrateOsLab(name,review,bytes,password);
}
export async function confirmOsQualificationRecovery(name:string,bytes:Uint8Array,password:string,acknowledged:unknown){
 guard(name);if(acknowledged!==true||await inspectOsQualification(name)!=='ABSENT')throw Error('Restauration OS non admissible');
 return initializeOsBackupLab(name,bytes,password);
}
export async function admittedOsRepository(name:string){
 guard(name);if(await inspectOsQualification(name)!=='READY')throw Error('Écritures OS verrouillées');
 return new OsBusinessLabRepository(name);
}
