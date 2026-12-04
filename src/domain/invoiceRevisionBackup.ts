import {parseBackup,assertFinancialAdmission,planBackupRestore} from '../data/backup.ts';
import type {Backup} from '../data/backup.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {readInvoiceRevisionRegistry,mergeInvoiceRevisionRegistries} from './invoiceRevisionRegistry.ts';
import type {InvoiceRevisionRegistry} from './invoiceRevisionRegistry.ts';
/** Candidate V12 envelope. Native base codec remains authoritative for all previous modules.
 * Pure preparation only; caller must atomically commit native restore plan AND revisions. */
export type RevisionBackupV12={version:12;base:Backup;revisions:InvoiceRevisionRegistry};
const limit=50*1024*1024;
function bounded(x:unknown){
 const text=JSON.stringify(x);
 if(typeof text!=='string'||text.length>limit||new TextEncoder().encode(text).byteLength>limit)throw Error('Sauvegarde trop volumineuse ou invalide');
}
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
function native(x:unknown):Backup{
 if(!object(x)||Object.hasOwn(x,'revisions')||Object.hasOwn(x,'base')||x.version===12)throw Error('Base de sauvegarde incohérente');
 const b=parseBackup(x);assertFinancialAdmission(b.documents);return b;
}
export function makeRevisionBackup(base:unknown,revisions:unknown):RevisionBackupV12{
 bounded(base);const b=native(base);
 const out:RevisionBackupV12={version:12,base:b,revisions:readInvoiceRevisionRegistry(revisions,b.documents)};
 bounded(out);return out;
}
export function parseRevisionBackup(raw:unknown):RevisionBackupV12{
 bounded(raw);
 if(!object(raw))throw Error('Sauvegarde invalide');
 if(raw.version!==12)return makeRevisionBackup(raw,undefined);
 if(Object.keys(raw).sort().join(',')!=='base,revisions,version'||raw.revisions===undefined)throw Error('Enveloppe V12 invalide');
 return makeRevisionBackup(raw.base,raw.revisions);
}
export const revisionBackupReviewToken=(backup:RevisionBackupV12)=>recordSnapshot(backup);
export function prepareRevisionRestore(currentRaw:unknown,incomingRaw:unknown,expectedCurrent:string){
 const current=parseRevisionBackup(currentRaw),incoming=parseRevisionBackup(incomingRaw);
 if(revisionBackupReviewToken(current)!==expectedCurrent)throw Error('Sauvegarde locale modifiée depuis la revue');
 const a=current.base,b=incoming.base;
 const nativePlan=planBackupRestore(a.documents,a.counters,a.ledger,b,a.business,a.modules,a.projects,a.clients,a.costs,a.catalog,a.contracts);
 const revisions=mergeInvoiceRevisionRegistries(current.revisions,incoming.revisions,a.documents,b.documents,b.documents);
 return {incoming,nativePlan,revisions,requiresAtomicCommit:true as const,canActivate:false as const};
}
