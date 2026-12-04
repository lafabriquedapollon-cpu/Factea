import {parseBackup,revisionBackupWire} from './backup.ts';
import type {Backup} from './backup.ts';
import {readUnifiedVersionRegistry} from '../domain/documentVersionRegistry.ts';
import type {UnifiedVersionRegistry} from '../domain/documentVersionRegistry.ts';
/** Candidate wire only: V13 is deliberately rejected by the production V12 decoder. */
export const DOCUMENT_VERSION_BACKUP=13 as const;
export const DOCUMENT_VERSION_DB=14 as const;
export const DOCUMENT_VERSION_KEY='document-versions-v1';
export type UnifiedDocumentBackup={base:Backup;versions:UnifiedVersionRegistry};
export function parseDocumentVersionBackup(raw:unknown):UnifiedDocumentBackup{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Sauvegarde documentaire invalide');
 const x=raw as Record<string,unknown>;
 if(x.version!==DOCUMENT_VERSION_BACKUP){
  // Older flat decoders may ignore unknown top-level fields.
  if(Object.hasOwn(x,'versions')||Object.hasOwn(x,'documentVersions'))throw Error('Versions hors enveloppe V13');
  const base=parseBackup(raw);
  return {base,versions:readUnifiedVersionRegistry(undefined,base.documents,base.revisions)};
 }
 if(Object.keys(x).sort().join(',')!=='base,version,versions'||x.versions===undefined||x.versions===null||!x.base||typeof x.base!=='object'||(x.base as {version?:unknown}).version===13||Object.hasOwn(x.base,'versions')||Object.hasOwn(x.base,'documentVersions'))throw Error('Enveloppe V13 invalide');
 const base=parseBackup(x.base),versions=readUnifiedVersionRegistry(x.versions,base.documents,base.revisions);
 return {base,versions};
}
export function documentVersionBackupWire(base:Backup,raw:unknown){
 const canonical=parseBackup(revisionBackupWire(base)),versions=readUnifiedVersionRegistry(raw,canonical.documents,canonical.revisions);
 return {version:DOCUMENT_VERSION_BACKUP,base:revisionBackupWire(canonical),versions};
}

/** Fresh initialization requires explicitly supplied counters, including nested legacy V12 envelopes. */
export function parseDocumentVersionInitializationBackup(raw:unknown):UnifiedDocumentBackup{
 const parsed=parseDocumentVersionBackup(raw);
 let base=raw as Record<string,unknown>;
 if(base.version===13)base=base.base as Record<string,unknown>;
 if(base.version===12&&Object.hasOwn(base,'base'))base=base.base as Record<string,unknown>;
 if(!Array.isArray(base.counters))throw Error('Copie sans compteurs explicites : reprise documentaire refusée.');
 return parsed;
}
