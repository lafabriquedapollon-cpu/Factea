import {ARCHIVE_WIRE_LIMIT} from './archiveBackup.ts';
import {parseSimulationBackup,type SimulationBackupWire} from './simulationBackup.ts';
import {parseReminderRegistry,type ReminderRegistry} from '../domain/osReminderRegistry.ts';
export type OsBackupWire={version:16;core:SimulationBackupWire;reminders:ReminderRegistry};
/** Candidate codec only: no change to the production reader, writer or DB schema. */
export async function parseOsBackup(raw:unknown,limit=ARCHIVE_WIRE_LIMIT):Promise<OsBackupWire>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='core,reminders,version'||!Number.isSafeInteger(limit)||limit<1||limit>ARCHIVE_WIRE_LIMIT)throw Error('Enveloppe OS invalide.');
 const x=structuredClone(raw) as Record<string,unknown>;
 if(x.version!==16||new TextEncoder().encode(JSON.stringify(x)).length>limit)throw Error('Sauvegarde OS invalide ou trop volumineuse.');
 const reminders=parseReminderRegistry(x.reminders),core=await parseSimulationBackup(x.core,limit);
 return {version:16,core,reminders};
}
