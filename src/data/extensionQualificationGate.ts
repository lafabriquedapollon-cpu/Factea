import {COMPANY_DB_PREFIX} from '../domain/osCompanyCatalog.ts';
import {OsBusinessLabRepository} from './osBusinessLabRepository.ts';
import {extensionAdmissionState,extensionLabTarget} from './extensionQualificationScope.ts';
import {exportExtensionLab,reviewExtensionMigrationLab,migrateExtensionLab,recoverExtensionLab,recoverV16AsExtensionLab} from './archiveRepository.ts';
const guard=(name:string)=>{if(name.startsWith(COMPANY_DB_PREFIX)||!extensionLabTarget(name)||typeof indexedDB.databases!=='function')throw Error('Admission DB18 non autorisée');};
export async function inspectExtensionQualification(name:string){
 guard(name);const v=(await indexedDB.databases()).find(d=>d.name===name)?.version,s=extensionAdmissionState(v);
 try{if(s==='READY')await exportExtensionLab(name);else if(s==='MIGRATE')await reviewExtensionMigrationLab(name);return s}catch{return 'BLOCKED' as const}
}
export async function reviewExtensionQualification(name:string){
 guard(name);if(await inspectExtensionQualification(name)!=='MIGRATE')throw Error('Migration DB18 non admissible');return reviewExtensionMigrationLab(name);
}
export async function confirmExtensionMigration(name:string,review:Parameters<typeof migrateExtensionLab>[1],bytes:Uint8Array,password:string,ack:unknown){
 guard(name);if(ack!==true||await inspectExtensionQualification(name)!=='MIGRATE')throw Error('Confirmation DB18 requise');return migrateExtensionLab(name,review,bytes,password);
}
export async function confirmExtensionRecovery(name:string,format:unknown,bytes:Uint8Array,password:string,ack:unknown){
 guard(name);if(ack!==true||await inspectExtensionQualification(name)!=='ABSENT')throw Error('Restauration DB18 non admissible');
 if(format===16)await recoverV16AsExtensionLab(name,bytes,password);else if(format===17)await recoverExtensionLab(name,bytes,password);else throw Error('Format explicite V16 ou V17 requis');
 if(await inspectExtensionQualification(name)!=='READY')throw Error('Reprise DB18 non admise');
}

export async function admittedExtensionRepository(name:string){guard(name);if(await inspectExtensionQualification(name)!=='READY')throw Error('Écritures DB18 verrouillées');return new OsBusinessLabRepository(name)}
