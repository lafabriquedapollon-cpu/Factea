import * as reader from '../../src/import/reader.ts';
import * as quote from '../../src/import/quote.ts';
import * as finance from '../../src/domain/finance.ts';
import * as documents from '../../src/domain/documents.ts';
import * as M from './message-review.mjs';
import * as G from './guided-review.mjs';
import * as R from './route-document.mjs';
import * as BC from './purchase-order.mjs';
import {compareSpatial} from './spatial-ocr.mjs';
import {runChecks} from './device-checks.mjs';
const L={...reader,...quote,...finance,...documents},el=id=>document.getElementById(id);
const cat=[{id:'uuid-chair-demo',designation:'Chaise',unit:'Pièce'},{id:'uuid-cover-demo',designation:'Housse',unit:'Pièce'}];
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const norm=x=>String(x??'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toUpperCase();
function exact(a,t){return a&&t&&a.type==='DEVIS'&&a.status==='DRAFT'&&a.number===''&&a.payments.length===0&&norm(a.client)===norm(t.client)&&norm(a.object)===norm(t.object)&&a.date===t.date&&a.totalHT===t.ht&&a.totalVAT===t.vat&&a.totalTTC===t.ttc&&a.lines.length===t.lines.length&&t.lines.every((r,i)=>['designation','unit','quantity','unitPriceHT','vatRate','discountPercent'].every(k=>typeof r[k]==='string'?norm(a.lines[i][k])===norm(r[k]):a.lines[i][k]===r[k]))}
async function makeFile(c){
 if(c.file){const res=await fetch('/device-fixtures/'+c.file,{cache:'no-store'});if(!res.ok)throw Error('fixture unavailable');const b=await res.arrayBuffer();if(await sha(b)!==c.sha256)throw Error('fixture hash');return new File([b],c.id+'.'+c.format)}
 const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=1000;const g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,1600,1000);g.fillStyle='#111';g.font='28px Arial';g.textBaseline='top';const xs=[45,370,520,685,875,1125,1325];for(let i=0;i<c.rows.length;i++){const row=c.rows[i];for(let j=0;j<row.length;j++)g.fillText(row[j],row.length>2?xs[j]:j===0?45:520,80+i*58)}const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));canvas.width=canvas.height=0;if(!blob)throw Error('canvas encoding');return new File([blob],c.id+'.png');
}
let report=null;
el('start').addEventListener('click',async()=>{
 el('start').disabled=true;el('save').disabled=true;el('results').textContent='';report=null;const rows=[];const start=performance.now();
 try{
  if(!isSecureContext||!crypto.subtle||typeof crypto.randomUUID!=='function')throw Error('Origine sécurisée requise (HTTPS local ou localhost).');
  el('status').textContent='Contrats en cours…';const contracts=await runChecks(L,M,G,R);rows.push(...contracts.results);
  const res=await fetch('/device-fixtures/manifest.json',{cache:'no-store'});if(!res.ok)throw Error('manifest');const cases=await res.json();if(cases.length!==9)throw Error('fixture count');
  for(const c of cases){
   el('status').textContent='Lecture : '+c.id;const t=performance.now();
   try{
    const file=await makeFile(c),source=await L.readDocument(file),spatial=c.rows?await compareSpatial(file,L):[];
    const before=R.routeDocument(source,spatial,null,L);let result=before;
    if(before.route==='purchase-order'&&before.status==='CONFIRMATION_REQUIRED'){const p=BC.inspectPurchaseOrder(source);result=R.routeDocument(source,spatial,{snapshot:p.snapshot,basis:'NET_HT',blankDiscountConfirmed:true,rows:p.items.map((r,i)=>({key:r.key,confirmed:true,vatRate:c.truth.lines[i].vatRate}))},L)}
    const pass=c.goal==='valid'?result.accepted&&exact(result.actual,c.truth)&&(before.route!=='purchase-order'||!before.accepted):!result.accepted;
    rows.push({id:c.id,pass:!!pass,ms:Math.round(performance.now()-t),route:result.route,accepted:result.accepted});
   }catch(e){rows.push({id:c.id,pass:false,error:String(e),ms:Math.round(performance.now()-t)})}
   el('results').textContent=rows.map(r=>(r.pass?'PASS ':'FAIL ')+r.id+(r.ms!==undefined?' · '+r.ms+' ms':'')).join('\n');
  }
 }catch(e){rows.push({id:'harness',pass:false,error:String(e)})}
 report={version:'P360-device-lab-1',scope:'synthetic contract/reader diagnostic, simulated approvals, no product persistence, UX or offline certification',secureContext:isSecureContext,viewport:{width:innerWidth,height:innerHeight},elapsedMs:Math.round(performance.now()-start),passed:rows.filter(x=>x.pass).length,total:rows.length,results:rows,qualified:rows.length===29&&rows.every(r=>r.pass)};
 el('status').textContent=(report.qualified?'PASS ':'FAIL ')+report.passed+'/'+report.total;el('results').textContent=JSON.stringify(report,null,2);el('save').disabled=false;el('start').disabled=false;window.deviceProof=report;
});
el('save').addEventListener('click',()=>{if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='parser360-device-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
el('inspect').addEventListener('click',()=>{const p=M.inspectMessage(el('message').value,cat);el('proposal').textContent=JSON.stringify({status:p.status,lines:p.lines?.map(({designation,quantity,unitPriceHT,vatRate})=>({designation,quantity,unitPriceHT,vatRate})),reason:p.reason},null,2)});
