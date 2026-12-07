// Versioned complete candidate backup: V14 archive + SC registry, a single encrypted payload.
import {record,fail} from '../domain/smartCalculator/inputs.ts';
import {parseSimulationRegistry,type SimulationRegistry} from '../domain/smartCalculator/registry.ts';
import {parseArchiveBackup,assertArchiveBudget,ARCHIVE_WIRE_LIMIT,type ArchiveBackupWire,type PdfArchive} from './archiveBackup.ts';
import type {UnifiedDocumentBackup} from './documentVersionBackup.ts';
export function assertCombinedSimulationBudget(base:UnifiedDocumentBackup,rows:PdfArchive[],simulations:SimulationRegistry,limit=ARCHIVE_WIRE_LIMIT){
 if(!Number.isSafeInteger(limit)||limit<1||limit>ARCHIVE_WIRE_LIMIT)return fail('SC_BACKUP_LIMIT');
 const extra=new TextEncoder().encode(JSON.stringify({version:15,archive:null,simulations})).length-4;
 const size=assertArchiveBudget(base,rows,limit)+extra;if(size>limit)return fail('SC_BACKUP_BUDGET');return size;
}
export type SimulationBackupWire={version:15;archive:ArchiveBackupWire;simulations:SimulationRegistry};
export function assertSimulationBackupBudget(w:SimulationBackupWire,limit=ARCHIVE_WIRE_LIMIT){
 if(!Number.isSafeInteger(limit)||limit<1||limit>ARCHIVE_WIRE_LIMIT)return fail('SC_BACKUP_LIMIT');
 const bytes=new TextEncoder().encode(JSON.stringify(w)).length;if(bytes>limit)return fail('SC_BACKUP_BUDGET');return bytes;
}
export async function parseSimulationBackup(input:unknown,limit=ARCHIVE_WIRE_LIMIT):Promise<SimulationBackupWire>{
 const x=record(input,['version','archive','simulations']);if(x.version!==15)return fail('SC_BACKUP_VERSION');
 const owned=structuredClone(x) as unknown as SimulationBackupWire;
 assertSimulationBackupBudget(owned,limit);
 await parseArchiveBackup(owned.archive);
 return {version:15,archive:owned.archive,simulations:parseSimulationRegistry(owned.simulations)};
}
