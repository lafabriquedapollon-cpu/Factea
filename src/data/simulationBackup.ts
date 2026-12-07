// Versioned complete candidate backup: V14 archive + SC registry, a single encrypted payload.
import {record,fail} from '../domain/smartCalculator/inputs.ts';
import {parseSimulationRegistry,type SimulationRegistry} from '../domain/smartCalculator/registry.ts';
import {parseArchiveBackup,ARCHIVE_WIRE_LIMIT,type ArchiveBackupWire} from './archiveBackup.ts';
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
