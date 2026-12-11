import {archiveEntries,type PdfArchiveMeta} from '../data/archiveBackup.ts';
import type {UnifiedDocumentBackup} from '../data/documentVersionBackup.ts';
import type {DocumentType,Status} from './types.ts';
export type LibraryRow={id:string;documentId:string;version:number;number:string;type:DocumentType;client:string;object:string;archivedAt:string;sha:string;snapshotSha:string;size:number;status:Status};
export function projectOsLibrary(base:UnifiedDocumentBackup,index:readonly PdfArchiveMeta[]):LibraryRow[]{
 const entries=new Map(archiveEntries(base).map(x=>[x.id,x.entry])),docs=new Map(base.base.documents.map(x=>[x.id,x])),seen=new Set<string>();
 return index.map(m=>{const e=entries.get(m.id),d=e&&docs.get(e.document.id);if(!e||!d||seen.has(m.id)||d.status==='DRAFT')throw Error('Référence bibliothèque invalide');seen.add(m.id);return {id:m.id,documentId:d.id,version:e.version,number:e.document.number,type:e.document.type,client:e.document.client,object:e.document.object,archivedAt:m.archivedAt,sha:m.sha,snapshotSha:m.snapshotSha,size:m.size,status:d.status}}).sort((a,b)=>b.archivedAt.localeCompare(a.archivedAt)||a.id.localeCompare(b.id));
}
const fold=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr').trim();
export function filterOsLibrary(rows:readonly LibraryRow[],query:string,type:DocumentType|'ALL'){
 if(typeof query!=='string'||query.length>160)throw Error('Recherche hors limites');const tokens=fold(query).split(/\s+/).filter(Boolean);
 return rows.filter(r=>(type==='ALL'||r.type===type)&&tokens.every(t=>fold([r.number,r.client,r.object,r.type,'V'+r.version].join(' ')).includes(t)));
}
export function resolveLibraryRow(rows:readonly LibraryRow[],reviewed:LibraryRow){
 const row=rows.find(r=>r.id===reviewed.id);if(!row||JSON.stringify(row)!==JSON.stringify(reviewed))throw Error('Archive modifiée ou indisponible : actualisez la bibliothèque.');return row;
}
