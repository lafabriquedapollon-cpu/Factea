// Isolated architecture experiment: route by extracted source, never case ID,
// test truth or expected outcome. No persistence or product code.
import {evaluateSemantic} from './semantic-ocr.mjs';
import {checkMetadata} from './source-metadata.mjs';
import {inspectPurchaseOrder,evaluatePurchaseOrder} from './purchase-order.mjs';
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
const reject=(route,reason)=>({route,status:'REVIEW_REQUIRED',accepted:false,reason});
function looksLikeBC(source){
 const rows=[...(source.tables??[]).flat(),...String(source.text??'').split(/\r?\n/).map(l=>l.split(/\t|\s*\|\s*/))];
 return rows.some(r=>{const cells=r.map(norm);return cells.includes('prix net')&&cells.includes('montant net')||cells.includes('unite com.')&&cells.includes('qte com.');});
}
export function routeDocument(source,spatial,confirmation,L){
 if(!source||!['PDF','EXCEL','WORD','TEXT','IMAGE'].includes(source.kind))return reject('unsupported','unsupported source');
 const metadata=checkMetadata([source]);if(!metadata.ok)return reject('metadata-conflict',metadata.reason);
 if(looksLikeBC(source)){
  const p=inspectPurchaseOrder(source);
  if(p.status!=='CONFIRMATION_REQUIRED')return{route:'purchase-order',...p};
  return{route:'purchase-order',...evaluatePurchaseOrder(source,confirmation,L)};
 }
 const semantic=evaluateSemantic(source,L);
 if(source.kind==='IMAGE'){
  // One fixed strategy established before this run. No picking the answer
  // whose total happens to match an expectation.
  const psm6=Array.isArray(spatial)?spatial.find(x=>x.psm==='6'):null;
  if(!psm6?.deskew||!psm6.words||psm6.words!==psm6.deskew.words)return reject('image-spatial','missing spatial evidence');
  const candidate=psm6.deskew;const metadata=checkMetadata([source,{kind:'IMAGE',text:candidate.extracted??'',tables:[]}]);if(!metadata.ok)return reject('image-spatial',metadata.reason);
  if(!candidate.accepted)return{route:'image-spatial',status:'REVIEW_REQUIRED',...candidate};
  if(semantic.accepted&&JSON.stringify(semantic.actual)!==JSON.stringify(candidate.actual))return reject('image-spatial','conflicting valid extractions');
  return{route:'image-spatial',status:'READY',...candidate};
 }
 if(source.kind==='PDF'&&source.warnings?.some(w=>/\bOCR\b/i.test(w)))return reject('scanned-pdf','spatial scanned PDF not qualified');
 return{route:'structured-labels',status:semantic.accepted?'READY':'REVIEW_REQUIRED',...semantic};
}
