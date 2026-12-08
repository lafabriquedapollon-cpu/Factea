// Dedicated isolated SC workbook path. The general document reader is not used:
// it formats numeric cells and does not establish the absence of formulas.
import {inspectZip,validateArchive} from '../import/limits.ts';
import {PORTABLE_LIMIT,assumptionsRowsToCsv} from '../domain/smartCalculator/portable.ts';
import {decodeScWorkbook,encodeScWorkbook,type ScXlsxCodec} from '../domain/smartCalculator/xlsxAssumptions.ts';
import {fail} from '../domain/smartCalculator/inputs.ts';
import {sha256} from './archiveBackup.ts';
const paths=new Set(['[Content_Types].xml','_rels/.rels','docProps/app.xml','docProps/core.xml','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/worksheets/sheet1.xml','xl/styles.xml','xl/theme/theme1.xml','xl/metadata.xml','xl/sharedStrings.xml']);
const vendor=async():Promise<ScXlsxCodec>=>import(/* @vite-ignore */ new URL('/vendor/xlsx-YQ4lDkt_.js',location.origin).href);
const noElements=(doc:Document,names:string[])=>names.every(name=>doc.getElementsByTagNameNS('*',name).length===0);
function decodeXml(raw:Uint8Array){
 let text:string;try{text=new TextDecoder('utf-8',{fatal:true}).decode(raw)}catch{return fail('SC_XLSX_XML_UTF8')}
 if(/<!DOCTYPE|<!ENTITY/i.test(text))return fail('SC_XLSX_XML_DTD');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.getElementsByTagNameNS('*','parsererror').length)return fail('SC_XLSX_XML');
 return doc;
}
async function inspectScXml(bytes:Uint8Array){
 if(!bytes.length||bytes.length>PORTABLE_LIMIT)return fail('SC_FILE_SIZE');
 const entries=inspectZip(bytes,'xlsx'),names=new Set(entries.map(e=>e.name));
 if(entries.length>paths.size||entries.some(e=>!paths.has(e.name)||e.size>PORTABLE_LIMIT)||entries.reduce((n,e)=>n+e.size,0)>PORTABLE_LIMIT)return fail('SC_XLSX_ARCHIVE_SCOPE');
 // Existing ZIP structure and streamed decompression bounds run before the vendor.
 await validateArchive(bytes,'xlsx');
 for(const e of entries){
  const part=bytes.slice(e.start,e.start+e.compressed);
  const raw=e.method===0?part:new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  if(raw.length!==e.size)return fail('SC_XLSX_XML_SIZE');
  const doc=decodeXml(raw);
  if(e.name.endsWith('.rels')){
   const base=e.name==='_rels/.rels'?'https://sc.invalid/':'https://sc.invalid/xl/workbook.xml';
   for(const el of Array.from(doc.getElementsByTagNameNS('*','Relationship'))){
    const mode=el.getAttribute('TargetMode'),target=el.getAttribute('Target');
    if((mode!==null&&mode!=='Internal')||!target||/[\\%?#]/.test(target))return fail('SC_XLSX_EXTERNAL');
    const url=new URL(target,base);
    if(url.origin!=='https://sc.invalid'||!names.has(url.pathname.slice(1)))return fail('SC_XLSX_EXTERNAL');
   }
  }
  if(e.name==='xl/workbook.xml'){
   if(!noElements(doc,['definedName','externalReference','pivotCache','customWorkbookView']))return fail('SC_XLSX_ACTIVE_CONTENT');
   const sheets=Array.from(doc.getElementsByTagNameNS('*','sheet'));
   if(sheets.length!==1||sheets[0].getAttribute('name')!=='SC'||!['visible',null].includes(sheets[0].getAttribute('state')))return fail('SC_XLSX_SHEET');
  }
  if(e.name==='xl/worksheets/sheet1.xml'){
   if(!noElements(doc,['f','hyperlink','drawing','legacyDrawing','oleObject','control','tablePart','mergeCell','extLst','dataValidation','conditionalFormatting']))return fail('SC_XLSX_ACTIVE_CONTENT');
   for(const name of ['row','col'])for(const el of Array.from(doc.getElementsByTagNameNS('*',name)))if(![null,'0','false'].includes(el.getAttribute('hidden')))return fail('SC_XLSX_HIDDEN');
   const cells=Array.from(doc.getElementsByTagNameNS('*','c')),seen=new Set<string>();
   if(cells.length>96)return fail('SC_XLSX_RANGE');
   for(const el of cells){const addr=el.getAttribute('r'),type=el.getAttribute('t');if(!addr||! /^[ABC]([1-9]|[12][0-9]|3[0-2])$/.test(addr)||seen.has(addr)||!['s','inlineStr','str'].includes(type??''))return fail('SC_XLSX_CELL_XML');seen.add(addr);}
  }
 }
}
export async function readSimulationXlsx(file:Blob){
 if(file.size<=0||file.size>PORTABLE_LIMIT)return fail('SC_FILE_SIZE');
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(bytes.byteLength!==file.size)return fail('SC_FILE_SIZE');
 await inspectScXml(bytes);
 const p=decodeScWorkbook(bytes,await vendor()),fileSha256=await sha256(bytes);
 return {format:'XLSX' as const,fileSha256,review:p.review,...(p.review.status==='READY_FOR_REVIEW'?{csv:assumptionsRowsToCsv(p.rows)}:{})};
}
export async function exportSimulationXlsx(registry:unknown,id:unknown,revision:unknown){
 const bytes=encodeScWorkbook(registry,id,revision,await vendor());
 await inspectScXml(bytes);
 return new Blob([new Uint8Array(bytes)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
