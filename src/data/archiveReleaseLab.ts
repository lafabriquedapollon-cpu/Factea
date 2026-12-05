import {archiveCandidateTarget} from './archiveCandidate.ts';
import {RELEASE} from './release.ts';
import {archiveLabReady,exportArchiveLab,reviewArchiveMigrationLab} from './archiveRepository.ts';
import {parseDocumentVersionBackup} from './documentVersionBackup.ts';
import {archiveBackupWire,archiveWireContent,parseArchiveBackup} from './archiveBackup.ts';
import type {ArchiveBackupWire} from './archiveBackup.ts';
import {decryptArchiveImport,encryptArchiveBackup,encryptBackup,encryptDocumentVersionBackup} from './encryptedBackup.ts';
import {recordSnapshot} from './reviewedRecord.ts';

export async function archiveReleaseLabSchema(name:string){
 if(RELEASE||(!name.startsWith('factea-docu-lab-u3c-')&&!archiveCandidateTarget(name)))throw Error('Base archive isolée requise');
 if(typeof indexedDB.databases!=='function')throw Error('Présence base non vérifiable');
 const entry=(await indexedDB.databases()).find(d=>d.name===name);
 if(!entry)return null;
 if(entry.version!==13&&entry.version!==14&&entry.version!==15)throw Error('Schéma archive incompatible');
 return entry.version;
}
export type ArchiveMigrationReview=Awaited<ReturnType<typeof reviewArchiveMigrationLab>>;
export type ArchiveReleaseState={kind:'absent'}|{kind:'ready'}|{kind:'migration';review:ArchiveMigrationReview};
export async function inspectArchiveReleaseLab(name:string):Promise<ArchiveReleaseState>{
 const version=await archiveReleaseLabSchema(name);
 if(version===null)return {kind:'absent'};
 if(version===15){if(!await archiveLabReady(name))throw Error('Base archive non vérifiée');return {kind:'ready'}}
 return {kind:'migration',review:await reviewArchiveMigrationLab(name)};
}
const count=(v:ReturnType<typeof parseDocumentVersionBackup>)=>[...v.versions.native,...v.versions.continuations].reduce((n,c)=>n+c.entries.length,0);
/** Read-only, including an interrupted migration; never initialize or upgrade here. */
export async function readArchiveReleaseLabRescue(name:string){
 const version=await archiveReleaseLabSchema(name);
 if(version===null)throw Error('Aucune base archive présente');
 if(version===15){
  const wire=await exportArchiveLab(name),parsed=await parseArchiveBackup(wire);
  return {wire,backup:parsed.base.base,dbVersion:15,versionCount:count(parsed.base),archiveCount:parsed.archives.length};
 }
 const reviewed=await reviewArchiveMigrationLab(name),parsed=parseDocumentVersionBackup(reviewed.backup);
 return {wire:reviewed.backup,backup:parsed.base,dbVersion:reviewed.version,...(reviewed.version===14?{versionCount:count(parsed)}:{})};
}
export async function encryptVerifiedArchiveReleaseBackup(wire:unknown,password:string){
 const version=(wire as {version?:unknown})?.version;
 const bytes=version===14?await encryptArchiveBackup(wire,password):version===13?await encryptDocumentVersionBackup(wire,password):await encryptBackup(wire,password);
 const decoded=await decryptArchiveImport(bytes,password);
 if(version===14){
  const p=await parseArchiveBackup(decoded);
  if(archiveWireContent(await archiveBackupWire(p.base,p.archives))!==archiveWireContent(wire as ArchiveBackupWire))throw Error('Vérification archive échouée');
 }else if(recordSnapshot(decoded)!==recordSnapshot(wire))throw Error('Vérification de la copie échouée');
 return bytes;
}
