// Versioned complete candidate backup: V14 archive + SC registry, a single encrypted payload.
import {record,fail} from '../domain/smartCalculator/inputs.ts';
import {parseSimulationRegistry,type SimulationRegistry} from '../domain/smartCalculator/registry.ts';
import {parseArchiveBackup,assertArchiveBudget,ARCHIVE_WIRE_LIMIT,type ArchiveBackupWire,type PdfArchive} from './archiveBackup.ts';
import type {UnifiedDocumentBackup} from './documentVersionBackup.ts';
// Quote and catalogue receipts are legitimate tombstones after deletion.
// R20 rates and project identities, however, are retained by their business contracts.
export function assertRetainedTransferTargets(base:UnifiedDocumentBackup,simulations:SimulationRegistry){
 const rates=new Map((base.base.costs?.history.rates??[]).map(r=>[r.id,r]));
 const projects=new Map((base.base.projects?.state.projects??[]).map(p=>[p.id,p]));
 for(const r of simulations.costReceipts??[]){
  const rate=rates.get(r.rateId);
  if(!rate||rate.certainty!=='ESTIMATED'||rate.kind!=='PRODUCT'||rate.unit!=='kg'||rate.source!=='SC '+r.simulationId+' rev '+r.simulationRevision+' / import lot economic cost (simulation)'||rate.recordedAt<r.createdAt||rate.effectiveDate!==r.createdAt.slice(0,10)||rate.recordedAt.slice(0,10)!==rate.effectiveDate)return fail('SC_TRANSFER_COST_TARGET');
 }
 for(const r of simulations.projectReceipts??[]){
  const project=projects.get(r.projectId);
  if(!project||project.createdAt<r.createdAt)return fail('SC_TRANSFER_PROJECT_TARGET');
 }
}
export function assertCombinedSimulationBudget(base:UnifiedDocumentBackup,rows:PdfArchive[],simulations:SimulationRegistry,limit=ARCHIVE_WIRE_LIMIT){
 if(!Number.isSafeInteger(limit)||limit<1||limit>ARCHIVE_WIRE_LIMIT)return fail('SC_BACKUP_LIMIT');
 assertRetainedTransferTargets(base,simulations);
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
 const parsed=await parseArchiveBackup(owned.archive),simulations=parseSimulationRegistry(owned.simulations);
 assertRetainedTransferTargets(parsed.base,simulations);
 return {version:15,archive:owned.archive,simulations};
}
