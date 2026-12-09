// Shared read-only decoding of a transaction snapshot. No database access or writes.
import {READY_KEY} from './release.ts';
import {DOCUMENT_VERSION_KEY,documentVersionBackupWire,parseDocumentVersionBackup} from './documentVersionBackup.ts';
import {INVOICE_REVISIONS_KEY} from './invoiceRevisionRepository.ts';
import {CONTRACTS_KEY} from './contractRegistry.ts';
import {COSTS_KEY} from './costRegistry.ts';
import {PROJECTS_KEY} from './projectRegistry.ts';
import {MODULE_SETTINGS_KEY} from './moduleSettings.ts';
import {BUSINESS_KEY} from './businessState.ts';
import {LEDGER_KEY} from './expenseLedger.ts';
import {parseBackup,databaseBackup,attachInvoiceRevisions,type Backup} from './backup.ts';
import {archiveBackupWire,type PdfArchive} from './archiveBackup.ts';
import {recordSnapshot} from './reviewedRecord.ts';
import {parseSimulationBackup,type SimulationBackupWire} from './simulationBackup.ts';
export type RawArchiveSnapshot=Record<string,[IDBValidKey,unknown][]>;
type Raw=RawArchiveSnapshot;
const STORE='pdfArchives',INDEX='pdf-archive-index-v1',SC_STORE='smartCalculations',SC_KEY='registry-v1';
const assert=(condition:unknown,message:string)=>{if(!condition)throw Error(message)};
const same=(a:unknown,b:unknown)=>recordSnapshot(a)===recordSnapshot(b);
export const baseOf=(raw:Raw)=>{
 const settings=Object.fromEntries(raw.settings),values=(n:string)=>raw[n].map(([,v])=>v);
 const known=new Set([READY_KEY,'company',DOCUMENT_VERSION_KEY,INVOICE_REVISIONS_KEY,INDEX,LEDGER_KEY,BUSINESS_KEY,MODULE_SETTINGS_KEY,PROJECTS_KEY,COSTS_KEY,CONTRACTS_KEY]);
 assert(settings[READY_KEY]===1&&settings.company&&settings[DOCUMENT_VERSION_KEY]&&raw.settings.every(([k])=>typeof k==='string'&&known.has(k)),'Base non initialisée ou réglage inconnu');
 const fields={ledger:settings[LEDGER_KEY],business:settings[BUSINESS_KEY],modules:settings[MODULE_SETTINGS_KEY],projects:settings[PROJECTS_KEY],costs:settings[COSTS_KEY],contracts:settings[CONTRACTS_KEY]};
 const version=fields.contracts!==undefined?10:(fields.business as {valuation?:unknown}|undefined)?.valuation!==undefined?9:fields.costs!==undefined?8:fields.projects!==undefined?7:fields.modules!==undefined?6:fields.business!==undefined?5:fields.ledger!==undefined?4:3;
 const b=attachInvoiceRevisions(parseBackup(databaseBackup({version,...Object.fromEntries(Object.entries(fields).filter(([,v])=>v!==undefined)),documents:values('documents'),clients:values('clients'),catalog:values('catalog'),counters:values('counters'),company:settings.company,exportedAt:new Date().toISOString()} as Backup,14)),settings[INVOICE_REVISIONS_KEY]);
 return parseDocumentVersionBackup(documentVersionBackupWire(b,settings[DOCUMENT_VERSION_KEY]))
};
export const rowsOf=(raw:Raw)=>raw[STORE].map(([key,value])=>{const row=value as PdfArchive;assert(row&&key===row.id,'Clé archive incohérente');return row});
export const readWire=async(raw:Raw)=>{const wire=await archiveBackupWire(baseOf(raw),rowsOf(raw));assert(same(Object.fromEntries(raw.settings)[INDEX],wire.index),'Index archive incohérent');return wire};
export async function scWire(raw:Raw):Promise<SimulationBackupWire>{
 assert(raw[SC_STORE]?.length===1&&raw[SC_STORE][0][0]===SC_KEY,'Registre SC absent ou inconnu');
 return parseSimulationBackup({version:15,archive:await readWire(raw),simulations:raw[SC_STORE][0][1]});
}
