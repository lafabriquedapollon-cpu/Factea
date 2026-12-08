// L10C stage 1: bounded, local, read-only interchange. Never a business backup or write authority.
import {record,identifier,fail} from './inputs.ts';
import {canonical,readCanonical} from './models.ts';
import {parseSimulationRegistry,parseSimulationDraft,mutateSimulationRegistry,emptySimulationRegistry,type SimulationDraft} from './registry.ts';
import {templateFields,type DemoKind} from './demoExamples.ts';

export const PORTABLE_LIMIT=1024*1024;
const enc=new TextEncoder();
const FORMAT='FACTEA_SC_SNAPSHOT';
const TABLE='FACTEA_SC_ASSUMPTIONS_V1';
function boundedText(raw:unknown):string{
 if(typeof raw!=='string'||!raw.length||raw.length>PORTABLE_LIMIT||enc.encode(raw).length>PORTABLE_LIMIT)return fail('SC_FILE_SIZE');
 if(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(enc.encode(raw))!==raw)return fail('SC_FILE_UTF8');
 return raw;
}
export async function readPortableFile(file:Blob):Promise<string>{
 if(file.size<=0||file.size>PORTABLE_LIMIT)return fail('SC_FILE_SIZE');
 const bytes=await file.arrayBuffer();
 if(bytes.byteLength!==file.size)return fail('SC_FILE_SIZE');
 try{return boundedText(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes))}catch{return fail('SC_FILE_UTF8')}
}
function selected(registry:unknown,id:unknown,revision:unknown){
 const r=parseSimulationRegistry(registry),s=r.simulations.find(s=>s.id===identifier(id));
 const v=s?.versions.find(v=>v.revision===revision);
 if(!s||!v)return fail('SC_FILE_UNVALIDATED');
 return {id:s.id,revision:v.revision,draft:v.draft,version:v};
}
export function exportNativeSnapshot(registry:unknown,id:unknown,revision:unknown){
 const v=selected(registry,id,revision);
 return boundedText(canonical({format:FORMAT,version:1,source:{id:v.id,revision:v.revision,draft:v.draft,versions:[v.version]}}));
}
export function readNativeSnapshot(raw:unknown){
 const wire=boundedText(raw),x=record(readCanonical(wire),['format','version','source']);
 if(x.format!==FORMAT||x.version!==1)return fail('SC_FILE_VERSION');
 const s=record(x.source,['id','revision','draft','versions']);
 if(typeof s.revision!=='number'||!Number.isSafeInteger(s.revision)||s.revision<1||!Array.isArray(s.versions)||s.versions.length!==1)return fail('SC_FILE_SOURCE');
 const checked=parseSimulationRegistry({schema:1,revision:s.revision+1,simulations:[s]}).simulations[0];
 if(checked.versions[0].revision!==checked.revision)return fail('SC_FILE_SOURCE');
 return {format:'NATIVE' as const,wire,source:{id:checked.id,revision:checked.revision,reviewedAt:checked.versions[0].reviewedAt},draft:checked.draft};
}

// Stable machine field names and explicit units. Never infer a unit from a number or caption.
const units:Record<DemoKind,Record<string,string>>={
 IMPORT_DISTRIBUTION:{purchase:'USD',customsFx:'MAD/USD',paymentFx:'MAD/USD',duty:'%',vat:'%',recovery:'%',bank:'MAD',labor:'MAD',qtyIn:'kg',qtyOut:'kg',price:'MAD/kg',favorable:'MAD/kg',adverse:'MAD/kg'},
 TENDER:{qtyA:'Pièce',qtyB:'Pièce',priceB:'MAD/Pièce',directA:'MAD',directB:'MAD',overhead:'MAD',risk:'MAD',guarantee:'MAD',price:'MAD/Pièce',favorable:'MAD/Pièce',adverse:'MAD/Pièce'}
};
const header=['field','unit','value'];
const quoted=(s:string)=>'"'+s.replace(/"/g,'""')+'"';
export function assumptionsRowsToCsv(rows:unknown){
 const reviewed=reviewAssumptionsRows(rows);
 if(reviewed.status!=='READY_FOR_REVIEW')return fail('SC_FILE_REJECTED');
 return boundedText(reviewed.rows.map(r=>r.map(quoted).join(',')).join('\r\n')+'\r\n');
}
function tableRows(draft:SimulationDraft):string[][]{
 const u=units[draft.kind];
 return [header,['format','-',TABLE],['kind','-',draft.kind],['title','text','text:'+draft.title],['sourceText','text','text:'+draft.sourceText],
 ...templateFields(draft.kind).map(([id])=>[id,u[id],draft.values[id]]),
 ...(['price','favorable','adverse'] as const).map(id=>[id,u[id],draft[id]])];
}
export function exportAssumptionsCsv(registry:unknown,id:unknown,revision:unknown){
 const d=selected(registry,id,revision).draft;
 // Validate numeric grammar before export too, so no raw field can begin a spreadsheet formula.
 for(const row of tableRows(d).slice(5))if(!safeNumeric(row[2]))return fail('SC_FILE_NUMBER');
 return boundedText(tableRows(d).map(r=>r.map(quoted).join(',')).join('\r\n')+'\r\n');
}
const safeNumeric=(s:string)=>/^\d{1,12}(?:[.,]\d{1,6})?$/.test(s)&&!/^[1-9]\d{0,2}[.,]\d{3}$/.test(s);
// RFC4180 subset, UTF-8, comma delimiter, bounded rows/columns/cell length. No formula interpretation.
export function readCsvRows(input:unknown):string[][]{
 const raw=boundedText(input);
 const text=raw.startsWith('\uFEFF')?raw.slice(1):raw;
 const rows:string[][]=[];let row:string[]=[],cell='',state:'START'|'PLAIN'|'QUOTED'|'END'='START';
 const bad=()=>fail('SC_CSV_SYNTAX_ROW_'+(rows.length+1));
 const finishCell=()=>{if(cell.length>8200||row.length>=3)bad();row.push(cell);cell='';state='START';};
 const finishRow=()=>{finishCell();if(row.length!==3||rows.length>=32)bad();rows.push(row);row=[];};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(state==='QUOTED'){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else state='END';}else cell+=c;}
  else if(c===','){finishCell();}
  else if(c==='\n'||c==='\r'){if(c==='\r'){if(text[i+1]!=='\n')bad();i++;}finishRow();}
  else if(state==='END'){bad();}
  else if(c==='"'){if(state!=='START')bad();state='QUOTED';}
  else{state='PLAIN';cell+=c;}
  if(cell.length>8200)bad();
 }
 if(state==='QUOTED')bad();
 if(state!=='START'||row.length||cell.length)finishRow();
 if(!rows.length)return fail('SC_CSV_EMPTY');
 return rows;
}
type Issue={row:number;field:string;code:string};
export function reviewAssumptionsRows(input:unknown){
 if(!Array.isArray(input)||input.length<1||input.length>32)return fail('SC_TABLE_BOUND');
 const rows=input.map((r,i)=>{if(!Array.isArray(r)||r.length!==3||r.some(c=>typeof c!=='string'||c.length>8200))return fail('SC_TABLE_ROW_'+(i+1));return [...r] as string[];});
 const issues:Issue[]=[];
 const issue=(row:number,field:string,code:string)=>issues.push({row,field,code});
 if(canonical(rows[0])!==canonical(header))issue(1,'header','HEADER');
 const fields=new Map<string,{unit:string;value:string;row:number}>();
 for(let i=1;i<rows.length;i++){
  const [field,unit,value]=rows[i];
  if(fields.has(field)){issue(i+1,field,'DUPLICATE');continue}
  fields.set(field,{unit,value,row:i+1});
 }
 const kind=fields.get('kind')?.value;
 if(kind!=='IMPORT_DISTRIBUTION'&&kind!=='TENDER'){issue(fields.get('kind')?.row??0,'kind','KIND');return {status:'REJECTED' as const,issues};}
 const expected=new Map([['format','-'],['kind','-'],['title','text'],['sourceText','text'],...Object.entries(units[kind])]);
 for(const [field,r] of fields)if(!expected.has(field))issue(r.row,field,'UNKNOWN_FIELD');
 for(const [field,unit] of expected){
  const r=fields.get(field);
  if(!r){issue(0,field,'MISSING');continue}
  if(r.unit!==unit)issue(r.row,field,'UNIT');
  if(field==='format'&&r.value!==TABLE)issue(r.row,field,'VERSION');
  else if(field==='title'||field==='sourceText'){if(!r.value.startsWith('text:'))issue(r.row,field,'TEXT_PREFIX');}
  else if(unit!=='-'&&unit!=='text'&&!safeNumeric(r.value))issue(r.row,field,'NUMBER');
 }
 if(issues.length)return {status:'REJECTED' as const,issues};
 const v=(field:string)=>fields.get(field)!.value;
 let draft:SimulationDraft;
 try{draft=parseSimulationDraft({title:v('title').slice(5),kind,sourceText:v('sourceText').slice(5),values:Object.fromEntries(templateFields(kind).map(([id])=>[id,v(id)])),price:v('price'),favorable:v('favorable'),adverse:v('adverse')});}
 catch{issue(0,'draft','DRAFT_FIELDS');return {status:'REJECTED' as const,issues};}
 // Reuse exactly the validation path on an ephemeral registry; never persist it.
 try{const r=mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'fileCheck',draft});mutateSimulationRegistry(r,1,{kind:'VALIDATE',id:'fileCheck',expectedRevision:1,reviewedAt:'2026-01-01T00:00:00.000Z',acknowledged:true});}
 catch(e){issue(0,'draft',e instanceof Error?e.message:'SC_VALIDATION');return {status:'REJECTED' as const,issues};}
 return {status:'READY_FOR_REVIEW' as const,issues,draft,rows};
}
export function reviewAssumptionsCsv(input:unknown){
 try{return reviewAssumptionsRows(readCsvRows(input));}
 catch(e){return {status:'REJECTED' as const,issues:[{row:0,field:'file',code:e instanceof Error?e.message:'SC_CSV'}]};}
}
export function reviewPortableImport(registry:unknown,newId:unknown,format:unknown,raw:unknown){
 const r=parseSimulationRegistry(registry),id=identifier(newId),wire=boundedText(raw);
 if(r.simulations.some(s=>s.id===id))return fail('SC_FILE_ID_USED');
 let draft:SimulationDraft,source:unknown;
 if(format==='NATIVE'){const p=readNativeSnapshot(wire);draft=p.draft;source=p.source;}
 else if(format==='CSV'){const p=reviewAssumptionsCsv(wire);if(p.status!=='READY_FOR_REVIEW')return fail('SC_FILE_REJECTED');draft=p.draft;source={format:'CSV',rows:p.rows};}
 else return fail('SC_FILE_FORMAT');
 const plan={schema:1,kind:'IMPORT_NEW_DRAFT',format,wire,expectedRegistryRevision:r.revision,source,command:{kind:'CREATE',id,draft},validation:'NOT_INHERITED',transfers:'NOT_IMPORTED',execution:'DISABLED'} as const;
 // Dry run proves admission capacity and no collision, without altering the caller.
 mutateSimulationRegistry(r,r.revision,plan.command);
 canonical(plan);return plan;
}
export function confirmPortablePreview(registry:unknown,newId:unknown,format:unknown,raw:unknown,reviewed:unknown,acknowledged:unknown){
 if(acknowledged!==true)return fail('SC_FILE_REVIEW');
 const expected=reviewPortableImport(registry,newId,format,raw);
 if(canonical(expected)!==canonical(reviewed))return fail('SC_FILE_STALE');
 return expected;
}
