import {fail} from './inputs.ts';
import {reviewAssumptionsRows,assumptionsRowsToCsv,PORTABLE_LIMIT,exportAssumptionsCsv,readCsvRows} from './portable.ts';

type Cell={t?:unknown;v?:unknown;f?:unknown;F?:unknown;D?:unknown;l?:unknown;c?:unknown};
type Sheet=Record<string,unknown>;
export type ScXlsxCodec={version:string;read:(bytes:Uint8Array,options:Record<string,unknown>)=>unknown;write:(book:unknown,options:Record<string,unknown>)=>ArrayBuffer|Uint8Array;
 utils:{aoa_to_sheet:(rows:string[][])=>unknown;book_new:()=>unknown;book_append_sheet:(book:unknown,sheet:unknown,name:string)=>void}};
function plain(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v);}
export function extractScWorkbookRows(input:unknown){
 if(!plain(input)||!Array.isArray(input.SheetNames)||input.SheetNames.length!==1||input.SheetNames[0]!=='SC'||!plain(input.Sheets))return fail('SC_XLSX_SHEET');
 if(input.vbaraw!==undefined)return fail('SC_XLSX_ACTIVE_CONTENT');
 const meta=plain(input.Workbook)?input.Workbook:null;
 if(meta?.Names!==undefined&&(!Array.isArray(meta.Names)||meta.Names.length))return fail('SC_XLSX_NAMES');
 if(meta?.Sheets!==undefined&&(!Array.isArray(meta.Sheets)||meta.Sheets.length!==1||!plain(meta.Sheets[0])||meta.Sheets[0].Hidden!==0))return fail('SC_XLSX_HIDDEN');
 const sheet=input.Sheets.SC as Sheet;
 if(!plain(sheet)||typeof sheet['!ref']!=='string'||sheet['!merges']!==undefined)return fail('SC_XLSX_RANGE');
 const m=/^A1:C([1-9]|[12][0-9]|3[0-2])$/.exec(sheet['!ref']);
 if(!m)return fail('SC_XLSX_RANGE');
 const rows:string[][]=[],keys=new Set<string>();
 for(let i=1;i<=Number(m[1]);i++){
  const row:string[]=[];
  for(const col of ['A','B','C']){
   const addr=col+i,cell=sheet[addr] as Cell;keys.add(addr);
   if(!plain(cell)||cell.t!=='s'||typeof cell.v!=='string'||cell.v.length>8200||['f','F','D','l','c'].some(k=>Object.hasOwn(cell,k)))return fail('SC_XLSX_CELL_'+addr);
   row.push(cell.v);
  }
  rows.push(row);
 }
 if(Object.keys(sheet).some(k=>!k.startsWith('!')&&!keys.has(k)))return fail('SC_XLSX_EXTRA_CELL');
 return rows;
}
function codecVersion(x:ScXlsxCodec){if(x.version!=='0.20.3')return fail('SC_XLSX_VENDOR');}
export function decodeScWorkbook(bytes:Uint8Array,x:ScXlsxCodec){
 codecVersion(x);
 if(bytes.byteLength===0||bytes.byteLength>PORTABLE_LIMIT)return fail('SC_FILE_SIZE');
 const book=x.read(bytes,{type:'array',cellFormula:true,cellText:false,cellNF:true,cellDates:false,bookVBA:true,sheetStubs:true});
 const rows=extractScWorkbookRows(book);
 return {rows,review:reviewAssumptionsRows(rows)};
}
export function encodeScWorkbook(registry:unknown,id:unknown,revision:unknown,x:ScXlsxCodec){
 codecVersion(x);
 const rows=readCsvRows(exportAssumptionsCsv(registry,id,revision)),book=x.utils.book_new();
 x.utils.book_append_sheet(book,x.utils.aoa_to_sheet(rows),'SC');
 const data=x.write(book,{bookType:'xlsx',type:'array',compression:true}),bytes=new Uint8Array(data);
 if(bytes.byteLength<=0||bytes.byteLength>PORTABLE_LIMIT)return fail('SC_FILE_SIZE');
 const parsed=decodeScWorkbook(bytes,x);
 if(parsed.review.status!=='READY_FOR_REVIEW'||assumptionsRowsToCsv(parsed.rows)!==assumptionsRowsToCsv(rows))return fail('SC_XLSX_ROUNDTRIP');
 return bytes;
}
