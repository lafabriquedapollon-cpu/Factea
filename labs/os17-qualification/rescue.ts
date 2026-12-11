import {readOsRescueLab} from '../../src/data/osRescueLab.ts';
import {osCompiledRescueTarget} from '../../src/data/osQualificationScope.ts';
import {encryptOsBackup,decryptOsBackup} from '../../src/data/encryptedBackup.ts';
import {archiveWireContent,sha256} from '../../src/data/archiveBackup.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import type {OsBackupWire} from '../../src/data/osBackup.ts';
const summary=async(w:OsBackupWire)=>({version:w.version,reminders:w.reminders.revision,sha256:await sha256(new TextEncoder().encode(recordSnapshot({archive:archiveWireContent(w.core.archive),simulations:w.core.simulations,reminders:w.reminders}))),writes:'DISABLED'});
export async function inspect(name:string){return summary(await readOsRescueLab(name))}
export async function backup(name:string,password:string){const w=await readOsRescueLab(name);return {bytes:await encryptOsBackup(w,password),summary:await summary(w)}}
export async function verify(name:string,bytes:Uint8Array,password:string){if(!osCompiledRescueTarget(name))throw Error('Secours OS isolé requis');return summary(await decryptOsBackup(bytes,password))}
export const environment={mode:import.meta.env.MODE,dev:import.meta.env.DEV};
