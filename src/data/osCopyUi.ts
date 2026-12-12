import {archiveWireContent} from './archiveBackup.ts';
import {recordSnapshot} from './reviewedRecord.ts';
import {MAX_ENCRYPTED_BYTES,encryptOsBackup,decryptOsBackup,encryptSimulationBackup,decryptSimulationBackup} from './encryptedBackup.ts';
import type {OsBackupWire} from './osBackup.ts';
import type {SimulationBackupWire} from './simulationBackup.ts';
export const sameV15=(a:SimulationBackupWire,b:SimulationBackupWire)=>archiveWireContent(a.archive)===archiveWireContent(b.archive)&&recordSnapshot(a.simulations)===recordSnapshot(b.simulations);
export const sameV16=(a:OsBackupWire,b:OsBackupWire)=>sameV15(a.core,b.core)&&recordSnapshot(a.reminders)===recordSnapshot(b.reminders);
export async function readOsCopyFile(f:File){if(f.size<=0||f.size>MAX_ENCRYPTED_BYTES)throw Error('Copie hors limites');return new Uint8Array(await f.arrayBuffer())}
export function downloadOsCopy(bytes:Uint8Array,filename:string){const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export async function verifiedV15(w:SimulationBackupWire,pass:string){const bytes=await encryptSimulationBackup(w,pass);if(!sameV15(w,await decryptSimulationBackup(bytes,pass)))throw Error('Copie V15 différente');return bytes}
export async function verifiedV16(w:OsBackupWire,pass:string){const bytes=await encryptOsBackup(w,pass);if(!sameV16(w,await decryptOsBackup(bytes,pass)))throw Error('Copie V16 différente');return bytes}

import {encryptExtensionBackup,decryptExtensionBackup} from './encryptedBackup.ts';
import type {ExtensionBackupWire} from './extensionBackup.ts';
export const sameV17=(a:ExtensionBackupWire,b:ExtensionBackupWire)=>sameV16(a.core,b.core)&&recordSnapshot(a.custom)===recordSnapshot(b.custom);
export async function verifiedV17(w:ExtensionBackupWire,pass:string){const bytes=await encryptExtensionBackup(w,pass);if(!sameV17(w,await decryptExtensionBackup(bytes,pass)))throw Error('Copie V17 différente');return bytes}

import {encryptCompanyBackup,decryptCompanyBackup} from './encryptedBackup.ts';
import type {CompanyBackupWire} from './companyBackup.ts';
export const sameV18=(a:CompanyBackupWire,b:CompanyBackupWire)=>a.companyId===b.companyId&&sameV17(a.core,b.core);
export async function verifiedV18(w:CompanyBackupWire,pass:string){const bytes=await encryptCompanyBackup(w,pass);if(!sameV18(w,await decryptCompanyBackup(bytes,pass)))throw Error('Copie V18 différente');return bytes}
