import {SC_QA_MODE,SC_RELEASE_DB,scReleaseTarget} from './simulationReleaseScope.ts';
/** Compiled rehearsal only. This mode is never admitted on a deployed origin. */
export const ARCHIVE_CANDIDATE_DB=SC_QA_MODE?SC_RELEASE_DB:'facture-pwa-production-r9';
const mode=import.meta.env?.MODE;
export const ARCHIVE_CANDIDATE_MODE=mode==='archive-release-candidate'||mode==='archive-rescue-candidate';
export function archiveCandidateOrigin(){return ARCHIVE_CANDIDATE_MODE&&typeof location!=='undefined'&&globalThis.isSecureContext===true&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)}
export function archiveCandidateTarget(name:string){return name===ARCHIVE_CANDIDATE_DB&&archiveCandidateOrigin()}

/** Opt-in DB15 builds. Explicit origin pin, never selected by the default release build. */
export const ARCHIVE_RELEASE_MODE=mode==='archive-release'||mode==='archive-rescue';
export const ARCHIVE_RESCUE_MODE=mode==='archive-rescue';
export function archiveReleaseOrigin(){
 const pinned=import.meta.env?.VITE_FACTEA_ARCHIVE_ORIGIN;
 return ARCHIVE_RELEASE_MODE&&typeof location!=='undefined'&&globalThis.isSecureContext===true&&typeof pinned==='string'&&pinned===location.origin;
}
export function archiveReleaseTarget(name:string){return scReleaseTarget(name)||(!SC_QA_MODE&&name===ARCHIVE_CANDIDATE_DB&&archiveReleaseOrigin())}
export function archiveTarget(name:string){return archiveCandidateTarget(name)||archiveReleaseTarget(name)}
export function assertArchiveWriter(name:string){if(ARCHIVE_RESCUE_MODE)throw Error('Secours en lecture seule');if(archiveReleaseTarget(name)&&mode!=='archive-release'&&!scReleaseTarget(name))throw Error('Écriture archive non autorisée')}
