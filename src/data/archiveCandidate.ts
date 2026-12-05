/** Compiled rehearsal only. This mode is never admitted on a deployed origin. */
export const ARCHIVE_CANDIDATE_DB='facture-pwa-production-r9';
const mode=import.meta.env?.MODE;
export const ARCHIVE_CANDIDATE_MODE=mode==='archive-release-candidate'||mode==='archive-rescue-candidate';
export function archiveCandidateOrigin(){return ARCHIVE_CANDIDATE_MODE&&typeof location!=='undefined'&&globalThis.isSecureContext===true&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)}
export function archiveCandidateTarget(name:string){return name===ARCHIVE_CANDIDATE_DB&&archiveCandidateOrigin()}
