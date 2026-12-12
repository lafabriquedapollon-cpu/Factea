import {ARCHIVE_WIRE_LIMIT} from './archiveBackup.ts';
import {parseOsBackup,type OsBackupWire} from './osBackup.ts';
import {parseCustomRegistry,emptyCustomRegistry,type CustomRegistry} from '../domain/osCustomRegistry.ts';
export type ExtensionBackupWire={version:17;core:OsBackupWire;custom:CustomRegistry};
/** Isolated candidate codec. DB17 runtime and V16 reader unchanged. */
export async function parseExtensionBackup(raw:unknown,limit=ARCHIVE_WIRE_LIMIT):Promise<ExtensionBackupWire>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='core,custom,version'||!Number.isSafeInteger(limit)||limit<1||limit>ARCHIVE_WIRE_LIMIT)throw Error('Enveloppe extensions invalide.');
 const x=structuredClone(raw) as Record<string,unknown>;
 if(x.version!==17||new TextEncoder().encode(JSON.stringify(x)).length>limit)throw Error('Sauvegarde extensions invalide ou trop volumineuse.');
 const custom=parseCustomRegistry(x.custom),core=await parseOsBackup(x.core,limit);
 const result:ExtensionBackupWire={version:17,core,custom};
 if(new TextEncoder().encode(JSON.stringify(result)).length>limit)throw Error('Sauvegarde extensions trop volumineuse.');
 return result;
}
export async function upgradeV16ExtensionBackup(raw:unknown,limit=ARCHIVE_WIRE_LIMIT):Promise<ExtensionBackupWire>{return parseExtensionBackup({version:17,core:await parseOsBackup(raw,limit),custom:emptyCustomRegistry()},limit)}
