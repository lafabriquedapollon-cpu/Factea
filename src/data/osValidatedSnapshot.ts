import {archiveMeta,validateArchives,ARCHIVE_WIRE_LIMIT,type PdfArchive} from './archiveBackup.ts';
import {assertCombinedSimulationBudget} from './simulationBackup.ts';
import {parseSimulationRegistry,type SimulationRegistry} from '../domain/smartCalculator/registry.ts';
import {parseReminderRegistry,type ReminderRegistry} from '../domain/osReminderRegistry.ts';
import type {UnifiedDocumentBackup} from './documentVersionBackup.ts';
import {recordSnapshot} from './reviewedRecord.ts';
const assert=(ok:unknown,message:string)=>{if(!ok)throw Error(message)};
const enc=new TextEncoder();
export function assertOsSnapshotBudget(base:UnifiedDocumentBackup,rows:PdfArchive[],simulations:SimulationRegistry,reminders:ReminderRegistry,limit=ARCHIVE_WIRE_LIMIT){
 assert(Number.isSafeInteger(limit)&&limit>0&&limit<=ARCHIVE_WIRE_LIMIT,'Limite OS invalide');
 const overhead=enc.encode(JSON.stringify({version:16,core:null,reminders})).length-4;
 return assertCombinedSimulationBudget(base,rows,simulations,limit-overhead)+overhead;
}
/** Direct validation of a private, transaction-owned snapshot. No persistent cache.
 * The base is already decoded by baseOf (or by the wire codec in tests).
 * Verify every PDF byte hash, every version hash, exact index, both registries,
 * transfer references and exact compact V16 wire size without Base64 roundtrips. */
export async function validateOsSnapshotParts(base:UnifiedDocumentBackup,rows:PdfArchive[],index:unknown,sc:unknown,os:unknown,limit=ARCHIVE_WIRE_LIMIT){
 const simulations=parseSimulationRegistry(sc),reminders=parseReminderRegistry(os);
 const ordered=[...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 await validateArchives(base,ordered);
 const canonicalIndex=ordered.map(archiveMeta);
 assert(recordSnapshot(index)===recordSnapshot(canonicalIndex),'Index archive incohérent');
 // The legacy wire path bounds the unnormalized SC registry, then the V16
 // envelope with parsed SC and original OS data. Preserve both checks.
 assertCombinedSimulationBudget(base,ordered,sc as SimulationRegistry,limit);
 const size=assertOsSnapshotBudget(base,ordered,simulations,os as ReminderRegistry,limit);
 assertOsSnapshotBudget(base,ordered,simulations,reminders,limit);
 return {base,archives:ordered,index:canonicalIndex,simulations,reminders,size};
}
