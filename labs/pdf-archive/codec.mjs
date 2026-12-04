// Isolated proof of candidate envelope only. Not imported by the application.
import {createHash} from 'node:crypto';
import {parseBackup,revisionBackupWire} from '../../src/data/backup.ts';
const fail=m=>{throw Error(m)};
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===[...keys].sort().join(',');
const hash=b=>createHash('sha256').update(b).digest('hex');
const MAX=50*1024*1024;
const bounded=(x,limit)=>{const s=JSON.stringify(x);if(typeof s!=='string'||Buffer.byteLength(s)>limit)fail('Archive exceeds backup budget');return s};
const kinds=['standard','personalized','non-fiscal','unverified'];
const origins=['prepared','user-import'];
export function candidateArchive(base,entries,{limit=MAX}={}){
 if(!Number.isSafeInteger(limit)||limit<=0||limit>MAX)fail('Invalid budget');
 return readCandidate({version:13,base:revisionBackupWire(parseBackup(base)),pdfArchives:{schema:1,entries}},{limit});
}
export function readCandidate(raw,{limit=MAX}={}){
 if(!Number.isSafeInteger(limit)||limit<=0||limit>MAX)fail('Invalid budget');
 bounded(raw,limit);
 if(!exact(raw,['version','base','pdfArchives'])||raw.version!==13||!exact(raw.pdfArchives,['schema','entries'])||raw.pdfArchives.schema!==1||!Array.isArray(raw.pdfArchives.entries))fail('Unknown archive envelope');
 const base=revisionBackupWire(parseBackup(raw.base));
 const docs=parseBackup(base).documents, ids=new Set(), entries=[];
 for(const e of raw.pdfArchives.entries){
  if(!exact(e,['documentId','number','kind','origin','sha256','bytes'])||typeof e.documentId!=='string'||typeof e.number!=='string'||!kinds.includes(e.kind)||!origins.includes(e.origin)||typeof e.sha256!=='string'||!/^[0-9a-f]{64}$/.test(e.sha256)||typeof e.bytes!=='string'||!e.bytes.length)fail('Invalid entry');
  const d=docs.find(d=>d.id===e.documentId);
  if(!d||d.type!=='FACTURE'||d.status==='DRAFT'||d.number!==e.number)fail('Unbound archive');
  if((e.origin==='user-import')!==(e.kind==='unverified'))fail('Unverified provenance');
  const bytes=Buffer.from(e.bytes,'base64');
  if(bytes.toString('base64')!==e.bytes||bytes.subarray(0,5).toString('ascii')!=='%PDF-'||hash(bytes)!==e.sha256)fail('Invalid PDF bytes');
  const id=JSON.stringify([e.documentId,e.kind,e.origin,e.sha256]);
  if(ids.has(id))fail('Duplicate archive entry');ids.add(id);
  entries.push(structuredClone(e));
 }
 const out={version:13,base,pdfArchives:{schema:1,entries}};
 bounded(out,limit);return out;
}
export function candidateEntry(document,kind,origin,bytes){
 const b=Buffer.from(bytes);
 return {documentId:document.id,number:document.number,kind,origin,sha256:hash(b),bytes:b.toString('base64')};
}
