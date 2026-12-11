import {documentVersionBackupWire,parseDocumentVersionBackup} from './documentVersionBackup.ts';
import type {UnifiedDocumentBackup} from './documentVersionBackup.ts';
import type {DocumentVersion} from '../domain/documentVersion.ts';
import {recordSnapshot} from './reviewedRecord.ts';
export const ARCHIVE_WIRE_LIMIT=50*1024*1024;
export type PdfArchive={id:string;snapshotSha:string;sha:string;archivedAt:string;bytes:Uint8Array};
export type PdfArchiveMeta=Omit<PdfArchive,'bytes'>&{size:number};
const assert=(condition:unknown,message:string)=>{if(!condition)throw Error(message)};
const exact=(x:unknown,keys:string)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys;
const enc=new TextEncoder(),dec=new TextDecoder();
export const archiveId=(id:string,version:number)=>JSON.stringify([id,version]);
export const archiveEntries=(b:UnifiedDocumentBackup)=>[...b.versions.native,...b.versions.continuations].flatMap(c=>c.entries.map(entry=>({id:archiveId(c.documentId,entry.version),entry})));
export async function sha256(bytes:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes))),n=>n.toString(16).padStart(2,'0')).join('')}
// Byte-native where available; portable fallback has no per-byte callback or huge binary string.
const b64=(bytes:Uint8Array)=>{const native=(bytes as Uint8Array&{toBase64?:()=>string}).toBase64;if(typeof native==='function')return native.call(bytes);const parts:string[]=[];for(let i=0;i<bytes.length;i+=24576)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))));return parts.join('')};
const fromB64=(encoded:string)=>{const native=(Uint8Array as typeof Uint8Array&{fromBase64?:(s:string)=>Uint8Array}).fromBase64;if(typeof native==='function')return native.call(Uint8Array,encoded);const text=atob(encoded),bytes=new Uint8Array(text.length);for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);return bytes};
const order=(rows:PdfArchive[])=>[...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
export const archiveMeta=({bytes,...rest}:PdfArchive):PdfArchiveMeta=>({...rest,size:bytes.byteLength});
export async function createPdfArchive(entry:DocumentVersion,bytes:Uint8Array,now=new Date()):Promise<PdfArchive>{
 const owned=new Uint8Array(bytes);
 return {id:archiveId(entry.document.id,entry.version),snapshotSha:await sha256(enc.encode(recordSnapshot(entry))),sha:await sha256(owned),archivedAt:now.toISOString(),bytes:owned}
}
export async function validateArchives(base:UnifiedDocumentBackup,rows:PdfArchive[]){
 const entries=new Map(archiveEntries(base).map(x=>[x.id,x.entry])),seen=new Set<string>();
 for(const row of rows){
  assert(exact(row,'archivedAt,bytes,id,sha,snapshotSha')&&typeof row.id==='string'&&entries.has(row.id)&&!seen.has(row.id),'Référence archive invalide ou dupliquée');
  seen.add(row.id);
  assert(row.bytes instanceof Uint8Array&&row.bytes.length>5&&row.bytes.length<=ARCHIVE_WIRE_LIMIT&&dec.decode(row.bytes.subarray(0,5))==='%PDF-','PDF archive invalide');
  assert(typeof row.archivedAt==='string'&&Number.isFinite(Date.parse(row.archivedAt))&&new Date(row.archivedAt).toISOString()===row.archivedAt,'Date archive invalide');
  assert(row.snapshotSha===await sha256(enc.encode(recordSnapshot(entries.get(row.id)))),'Empreinte version invalide');
  assert(row.sha===await sha256(row.bytes),'Empreinte PDF invalide');
 }
}
/** Exact compact wire length, without allocating base64 strings or hashing inside IDB. */
export function assertArchiveBudget(base:UnifiedDocumentBackup,rows:PdfArchive[],limit=ARCHIVE_WIRE_LIMIT){
 const ordered=order(rows),canonical=documentVersionBackupWire(base.base,base.versions);
 const shell={version:14,base:canonical,index:ordered.map(archiveMeta),archives:ordered.map(({bytes,...r})=>({...r,b64:''}))};
 const size=enc.encode(JSON.stringify(shell)).length+ordered.reduce((n,r)=>n+4*Math.ceil(r.bytes.byteLength/3),0);
 assert(size<=limit,'Sauvegarde trop volumineuse.');
 return size
}
export async function archiveBackupWire(base:UnifiedDocumentBackup,rows:PdfArchive[],limit=ARCHIVE_WIRE_LIMIT){
 const canonical=documentVersionBackupWire(base.base,base.versions),ordered=order(structuredClone(rows));await validateArchives(parseDocumentVersionBackup(canonical),ordered);
 const wire={version:14 as const,base:canonical,index:ordered.map(archiveMeta),archives:ordered.map(({bytes,...r})=>({...r,b64:b64(bytes)}))};
 assert(enc.encode(JSON.stringify(wire)).length<=limit,'Sauvegarde trop volumineuse.');
 return wire
}
export type ArchiveBackupWire=Awaited<ReturnType<typeof archiveBackupWire>>;
export async function parseArchiveBackup(raw:unknown,limit=ARCHIVE_WIRE_LIMIT){
 assert(exact(raw,'archives,base,index,version'),'Enveloppe V14 invalide');
 const w=raw as ArchiveBackupWire;
 assert(w.version===14&&w.base?.version===13&&Array.isArray(w.index)&&Array.isArray(w.archives),'Enveloppe V14 invalide');
 assert(enc.encode(JSON.stringify(w)).length<=limit,'Sauvegarde trop volumineuse.');
 const base=parseDocumentVersionBackup(w.base);
 const rows=w.archives.map(r=>{assert(exact(r,'archivedAt,b64,id,sha,snapshotSha')&&typeof r.b64==='string','Archive invalide');const {b64:encoded,...rest}=r,bytes=fromB64(encoded);assert(b64(bytes)===encoded,'Base64 non canonique');return {...rest,bytes}});
 await validateArchives(base,rows);
 const ordered=order(rows);assert(recordSnapshot(w.index)===recordSnapshot(ordered.map(archiveMeta)),'Index archive incohérent');
 return {base,archives:ordered}
}

/** Counters are keyed records, not an ordered journal. All admitted values are compared.
 * A fresh restore can materialize baseline counters in a different insertion order.
 * Other arrays (including histories and archive index) retain exact order.
 */
export function archiveWireContent(w:ArchiveBackupWire){
 const b=parseDocumentVersionBackup(w.base),{exportedAt,counters,...rest}=b.base;
 const orderedCounters=[...counters].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 return recordSnapshot({base:{...rest,counters:orderedCounters},versions:b.versions,index:w.index,archives:w.archives})
}

// Diagnostic only: compare canonical strings already used by the strict migration guard.
// Never return identifiers, values, counts, or arbitrary keys from a backup.
export function archiveContentMismatchSections(incoming:string,reviewed:string):string[]{
 const a=JSON.parse(incoming),b=JSON.parse(reviewed),same=(x:unknown,y:unknown)=>recordSnapshot(x)===recordSnapshot(y);
 const sections:string[]=[];
 const labels:Record<string,string>={documents:'Documents',clients:'Clients',catalog:'Catalogue',company:'Réglages société',counters:'Compteurs',ledger:'Dépenses',business:'Stock et profil métier',modules:'Modules',projects:'Dossiers',costs:'Coûts',contracts:'Contrats',revisions:'Révisions',version:'Format',baseVersion:'Format',proformaBase:'Format'};
 for(const key of Object.keys(labels))if(!same(a.base?.[key],b.base?.[key]))sections.push(labels[key]);
 if(!same(a.versions,b.versions))sections.push('Versions documentaires');
 if(!same(a.index,b.index)||!same(a.archives,b.archives))sections.push('Archives PDF');
 return sections.length?[...new Set(sections)]:['Autres données historiques'];
}
