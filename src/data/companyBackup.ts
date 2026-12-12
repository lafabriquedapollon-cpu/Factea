import {ARCHIVE_WIRE_LIMIT} from './archiveBackup.ts';
import {parseExtensionBackup,type ExtensionBackupWire} from './extensionBackup.ts';
import {isCompanyId,assertCompanyBinding,assertLegacyCompanyAdoption,type CompanyId} from '../domain/osCompanyCatalog.ts';
export type CompanyBackupWire={version:18;companyId:CompanyId;core:ExtensionBackupWire};
/** V18 identifies one partition inside the authenticated payload. V17 is deliberately unbound. */
export async function parseCompanyBackup(raw:unknown,limit=ARCHIVE_WIRE_LIMIT):Promise<CompanyBackupWire>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='companyId,core,version'||!Number.isSafeInteger(limit)||limit<1||limit>ARCHIVE_WIRE_LIMIT)throw Error('Enveloppe société invalide.');
 const x=structuredClone(raw) as Record<string,unknown>;
 if(x.version!==18||!isCompanyId(x.companyId)||new TextEncoder().encode(JSON.stringify(x)).length>limit)throw Error('Sauvegarde société invalide ou trop volumineuse.');
 const next:CompanyBackupWire={version:18,companyId:x.companyId,core:await parseExtensionBackup(x.core,limit)};
 if(new TextEncoder().encode(JSON.stringify(next)).length>limit)throw Error('Sauvegarde société trop volumineuse.');
 return next;
}
export async function admitCompanyBackup(raw:unknown,expected:unknown,limit=ARCHIVE_WIRE_LIMIT){
 const w=await parseCompanyBackup(raw,limit);assertCompanyBinding(expected,w.companyId);return w;
}
/** Explicit one-time legacy adoption plan. Input must already be decrypted/authenticated by caller.
 * Does not create or modify any DB, does not mark catalog ready, and never rebinds a V18 copy. */
export async function bindLegacyCompanyBackup(raw:unknown,catalog:unknown,id:unknown,acknowledged:unknown,limit=ARCHIVE_WIRE_LIMIT){
 const companyId=assertLegacyCompanyAdoption(catalog,id,acknowledged);
 return parseCompanyBackup({version:18,companyId,core:await parseExtensionBackup(raw,limit)},limit);
}
