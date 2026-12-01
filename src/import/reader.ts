import{LIMITS,ensure,checkText,checkTables,fileKind,validateArchive}from './limits.ts';
import type {ExtractedDocument} from './parser-safety-v3.mjs';
const vendor=(name:string)=>new URL('/vendor/'+name,location.origin).href;
const load=async(name:string):Promise<any>=>import(/* @vite-ignore */ vendor(name));
const tidy=(s:string)=>s.replace(/\r\n?/g,'\n').replace(/\u0000/g,'').trim();
function guard(signal?:AbortSignal){if(signal?.aborted)throw new DOMException('Import annulé','AbortError')}
function positionalText(items:any[]):string{const positions=items.filter(x=>typeof x?.str==='string'&&Array.isArray(x.transform)&&x.str.trim()).map(x=>({text:x.str.trim(),x:x.transform[4] as number,y:x.transform[5] as number}));positions.sort((a,b)=>Math.abs(b.y-a.y)>2?b.y-a.y:a.x-b.x);const rows:(typeof positions)[]=[];for(const item of positions){const row=rows.find(r=>Math.abs(r[0].y-item.y)<=2);if(row)row.push(item);else rows.push([item])}return rows.map(r=>r.sort((a,b)=>a.x-b.x).map(x=>x.text).join('\t')).join('\n')}
// New source PDF layout: merge adjacent text runs in the same designation column.
// The marker selects geometry only. All financial evidence still passes the strict parser.
type GeneratedState={out:string[];previous:number};
function generatedText(items:any[],pageIndex:number,state:GeneratedState):string{
 const positions=items.filter(x=>typeof x?.str==='string'&&Array.isArray(x.transform)&&x.str.trim()).map(x=>({text:x.str as string,x:x.transform[4] as number,y:x.transform[5] as number,width:Number(x.width)||0}));
 positions.sort((a,b)=>Math.abs(b.y-a.y)>2?b.y-a.y:a.x-b.x);const rows:(typeof positions)[]=[];
 for(const item of positions){const row=rows.find(r=>Math.abs(r[0].y-item.y)<=2);if(row)row.push(item);else rows.push([item])}
 const merge=(r:typeof positions)=>{let t='',end=0;for(const x of r){if(t&&!/\s$/.test(t)&&!/^\s/.test(x.text)&&x.x-end>.7)t+=' ';t+=x.text;end=x.x+x.width}return t.trim()};
 let table=false,footer=false;let columns:{label:string;right:number}[]=[],leftLimit=0;const out=state.out;
 for(const r0 of rows){const r=r0.sort((a,b)=>a.x-b.x),first=r[0].text.trim(),low=r[0].y<160;
 if(low&&r.length===1&&/^Coordonnées\s*:/i.test(first)){footer=true;continue}
 if(footer&&low&&r.length===1)continue;
 if(low&&r.length===1&&/^Page \d+ \/ \d+$/.test(first))continue;
 if(pageIndex>1&&r[0].y>(297-24)*72/25.4&&r.length<=2)continue;
 if(/^(Client|Objet)\s*:$/i.test(first)){table=false;state.previous=-1;out.push(first+' '+merge(r.slice(1)));continue}
 if(/^DÉSIGNATION$/i.test(first)&&r.some(x=>/^PU HT$/i.test(x.text.trim()))){
 const labels=r.map(x=>x.text.trim().toUpperCase()),expected=['DÉSIGNATION','UNITÉ','QTÉ','PU HT',...(labels.includes('TVA %')?['TVA %']:[]),...(labels.includes('REMISE %')?['REMISE %']:[]),'TOTAL HT'];
 if(JSON.stringify(labels)===JSON.stringify(expected)){
  table=true;columns=r.slice(1).map((x,i)=>({label:expected[i+1],right:x.x+x.width}));
  const freed=14*(Number(!labels.includes('TVA %'))+Number(!labels.includes('REMISE %')));
  leftLimit=(80+freed)*72/25.4;
  out.push(r.map(x=>x.text.trim()).join('\t'));continue;
 }
 table=false;state.previous=-1;out.push(r.map(x=>x.text.trim()).join('\t'));out.push('STRUCTURE PDF AMBIGUË');continue
 }
 if(table&&(/^(Total|Remise globale|Le client|Page\s)/i.test(first))){table=false;state.previous=-1}
 if(table){const left=r.filter(x=>x.x<leftLimit),rest=r.filter(x=>x.x>=leftLimit);
 if(left.length&&rest.length===0&&state.previous>=0){const cells=out[state.previous].split('\t');cells[0]+=' '+merge(left);out[state.previous]=cells.join('\t');continue}
 if(left.length&&rest.length){
  const values=columns.map(()=>[] as typeof positions);let ambiguous=false;
  for(const cell of rest){const matches=columns.map((c,i)=>({i,delta:Math.abs(cell.x+cell.width-c.right)})).filter(c=>c.delta<=3);
   if(matches.length!==1){ambiguous=true;break}values[matches[0].i].push(cell)}
  // V1 generator omits zero VAT/discount cells when their column exists. Never infer required cells.
  const cells=values.map((v,i)=>v.length===1?v[0].text.trim():!v.length&&['TVA %','REMISE %'].includes(columns[i].label)?'0':'');
  if(!ambiguous&&values.every(v=>v.length<=1)&&cells.every(Boolean)){
   out.push([merge(left),...cells].join('\t'));state.previous=out.length-1;continue
  }
 }
 // Do not discard an ambiguous line or attach its continuation to another article.
 state.previous=-1;out.push('STRUCTURE PDF AMBIGUË');continue
 }
 out.push(r.map(x=>x.text.trim()).join('\t'));
 }return out.join('\n');
}

async function recognize(source:Blob|HTMLCanvasElement,signal?:AbortSignal):Promise<string>{guard(signal);const {default:ocr}=await load('tesseract.esm.min.js');const worker=await ocr.createWorker(['fra','eng'],1,{workerPath:new URL('/ocr/worker.min.js',location.origin).href,corePath:new URL('/ocr/tesseract-core-lstm.wasm.js',location.origin).href,langPath:new URL('/ocr/',location.origin).href,workerBlobURL:false,cacheMethod:'none'});const abort=()=>void worker.terminate();signal?.addEventListener('abort',abort,{once:true});try{guard(signal);return tidy((await worker.recognize(source)).data.text)}finally{signal?.removeEventListener('abort',abort);await worker.terminate().catch(()=>{})}}
export async function readDocument(file:File,signal?:AbortSignal):Promise<ExtractedDocument>{
 guard(signal);if(file.size>20*1024*1024)throw new Error('Fichier supérieur à 20 Mo');const ext=file.name.split('.').at(-1)?.toLowerCase()??'';const bytes=new Uint8Array(await file.arrayBuffer());fileKind(bytes,ext);if(ext==='docx'||ext==='xlsx')await validateArchive(bytes,ext,signal);guard(signal);const result=(kind:string,text:string,tables:string[][][]=[],warnings:string[]=[]):ExtractedDocument=>({kind,name:file.name,text:checkText(tidy(text)),tables:checkTables(tables),warnings});
 if(ext==='pdf'){const pdf=await load('pdf-DMRcuM1e.js');pdf.GlobalWorkerOptions.workerSrc=vendor('pdf.worker.min-CHFwMXne.mjs');const task=pdf.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,maxImageSize:LIMITS.pixels});const abort=()=>void task.destroy();signal?.addEventListener('abort',abort,{once:true});try{const doc=await task.promise;const meta=await doc.getMetadata().catch(()=>null);const ownLayout=meta?.info?.Subject==='FACTEA-RECONSTRUCTION-V1';if(doc.numPages>40)throw new Error('PDF supérieur à 40 pages');const pages:string[]=[],generated:GeneratedState={out:[],previous:-1};let scanned=0;for(let i=1;i<=doc.numPages;i++){guard(signal);const page=await doc.getPage(i);const items=(await page.getTextContent()).items;ensure(items.length<=LIMITS.pdfItems,'page PDF trop dense');ensure(items.reduce((n:number,x:any)=>n+('str'in x?String(x.str).length:0),0)<=LIMITS.text,'page PDF trop volumineuse');const text=positionalText(items);if(text.trim()){if(ownLayout)generatedText(items,i,generated);else pages.push(text)}else{const viewport=page.getViewport({scale:2});const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);if(canvas.width*canvas.height>16000000)throw new Error('Page trop grande');await page.render({canvas,viewport}).promise;const recognized=await recognize(canvas,signal);if(ownLayout){generated.out.push(recognized);generated.previous=-1}else pages.push(recognized);scanned++;canvas.width=0;canvas.height=0}page.cleanup();ensure((ownLayout?generated.out:pages).reduce((n,s)=>n+s.length,0)<=LIMITS.text,'texte PDF trop volumineux')}return result('PDF',ownLayout?generated.out.join('\n'):pages.join('\n'),[],scanned?['OCR utilisé sur '+scanned+' page(s) : vérifier le document original.']:[])}finally{signal?.removeEventListener('abort',abort);await task.destroy().catch(()=>{})}}
 if(['xlsx','xls','csv'].includes(ext??'')){const x=await load('xlsx-YQ4lDkt_.js');if(ext==='xls')ensure(bytes.length<=5*1024*1024,'XLS supérieur à 5 Mo');if(ext==='csv')ensure(bytes.length<=LIMITS.text,'CSV trop volumineux');const book=x.read(bytes,{type:'array',cellDates:true});ensure(book.SheetNames.length<=LIMITS.sheets,'trop de feuilles');for(const name of book.SheetNames){const ref=book.Sheets[name]['!ref'];if(!ref)continue;const r=x.utils.decode_range(ref);ensure(r.e.r-r.s.r+1<=LIMITS.rows&&r.e.c-r.s.c+1<=LIMITS.columns&&(r.e.r-r.s.r+1)*(r.e.c-r.s.c+1)<=LIMITS.cells,'plage Excel trop grande')}const tables:string[][][]=book.SheetNames.map((n:string)=>x.utils.sheet_to_json(book.Sheets[n],{header:1,raw:false,defval:null}).map((r:unknown[])=>r.map(v=>String(v??''))));return result('EXCEL',tables.flat().map(r=>r.join(' | ')).join('\n'),tables)}
 if(ext==='docx'){const word=await import('mammoth');const arrayBuffer=bytes.buffer;const [raw,html]=await Promise.all([word.extractRawText({arrayBuffer}),word.convertToHtml({arrayBuffer},{externalFileAccess:false,convertImage:word.images.imgElement(async()=>({src:''}))})]);checkText(raw.value);ensure(html.value.length<=4*LIMITS.text,'HTML Word trop volumineux');const inert=document.createElement('template');inert.innerHTML=html.value;const tables=Array.from(inert.content.querySelectorAll('table')).map(t=>Array.from(t.rows).map(r=>Array.from(r.cells).map(c=>tidy(c.textContent??''))));return result('WORD',raw.value,tables)}
 if(['png','jpg','jpeg','webp','bmp','gif'].includes(ext??'')){const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();ensure(img.naturalWidth*img.naturalHeight<=LIMITS.pixels,'image trop grande');return result('IMAGE',await recognize(file,signal),[],['OCR : vérifier le document original.'])}finally{URL.revokeObjectURL(url)}}
 if(ext==='txt')return result('TEXT',await file.text());throw new Error('Format non pris en charge');
}

