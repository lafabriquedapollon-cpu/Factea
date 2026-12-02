import fs from'node:fs';import path from'node:path';import assert from'node:assert/strict';import{createHash}from'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toUpperCase();
const keys=['designation','unit','quantity','unitPriceHT','vatRate','discountPercent'];
export async function runUnseen(page,folder,out,engine){
 const manifest=fs.readFileSync(path.join(folder,'manifest.json')),cases=JSON.parse(manifest);assert.equal(cases.length,24);const results=[];
 for(const c of cases){
  const bytes=c.file?fs.readFileSync(path.join(folder,c.file)):null;if(bytes)assert.equal(hash(bytes),c.sha256);
  const recipe={format:c.format,rows:c.rows,angle:c.angle,font:c.font,confirmationRates:c.confirmationRates};
  let timer;const result=await Promise.race([page.evaluate(async({recipe,bytes})=>{
   const L=window.lab;let f;
   if(bytes)f=new File([new Uint8Array(bytes)],'input.'+recipe.format);
   else{const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=1080;const g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,1800,1080);g.translate(900,540);g.rotate(recipe.angle);g.translate(-900,-540);g.fillStyle='#171717';g.font=recipe.font+'px Arial';g.textBaseline='top';const xs=[50,350,535,735,1030,1370,1570];recipe.rows.forEach((row,i)=>row.forEach((cell,j)=>g.fillText(cell,row.length>2?xs[j]:j===0?50:600,90+i*63)));const blob=await new Promise(r=>canvas.toBlob(r,recipe.format==='jpg'?'image/jpeg':'image/png',.68));f=new File([blob],'input.'+recipe.format);canvas.width=0;canvas.height=0}
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
   const start=performance.now();let source;
   try{source=await L.readDocument(f)}catch(e){return{sha,accepted:false,route:'reader-rejected',error:String(e),ms:Math.round(performance.now()-start)}}
   const spatial=source.kind==='IMAGE'?await window.spatialLab.compareSpatial(f,L):[];
   const before=window.routeLab.routeDocument(source,spatial,null,L);let candidate=before;
   if(before.status==='CONFIRMATION_REQUIRED'&&before.route==='purchase-order'&&Array.isArray(recipe.confirmationRates)){
    const p=window.bcLab.inspectPurchaseOrder(source);candidate=window.routeLab.routeDocument(source,spatial,{snapshot:p.snapshot,basis:'NET_HT',blankDiscountConfirmed:true,rows:p.items.map((r,i)=>({key:r.key,confirmed:true,vatRate:recipe.confirmationRates[i]}))},L);
   }
   return{sha,...candidate,before:before.status,beforeAccepted:before.accepted,extracted:source.text,ms:Math.round(performance.now()-start)};
  },{recipe,bytes:bytes?Array.from(bytes):null}),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('unseen case timeout '+c.id)),120000))]).finally(()=>clearTimeout(timer));
  const t=c.truth,a=result.actual;const exact=!!a&&norm(a.client)===norm(t.client)&&norm(a.object)===norm(t.object)&&a.date===t.date&&a.totalHT===t.ht&&a.totalVAT===t.vat&&a.totalTTC===t.ttc&&a.globalDiscount===t.globalDiscount&&a.type==='DEVIS'&&a.status==='DRAFT'&&a.number===''&&a.payments.length===0&&a.lines.length===t.lines.length&&t.lines.every((l,i)=>keys.every(k=>typeof l[k]==='string'?norm(a.lines[i][k])===norm(l[k]):a.lines[i][k]===l[k]));
  results.push({id:c.id,format:c.format,goal:c.goal,variant:c.variant,exact,...result});console.log('P360_UNSEEN_CASE',c.id,c.goal,result.accepted?'READY':'BLOCKED',exact?'EXACT':'NOT_EXACT',result.route);fs.writeFileSync(path.join(out,'unseen-partial.json'),JSON.stringify(results,null,2));
 }
 const valid=results.filter(r=>r.goal==='valid'),review=results.filter(r=>r.goal==='review'),unsafe=results.filter(r=>r.accepted&&(r.goal==='review'||!r.exact)).map(r=>r.id);
 const summary={engine,cases:24,valid:valid.length,validExact:valid.filter(r=>r.exact).length,review:review.length,reviewBlocked:review.filter(r=>!r.accepted).length,unsafeAccepted:unsafe,manifestSHA256:hash(manifest),coverageGate:valid.filter(r=>r.exact).length>=Math.ceil(valid.length*.9),safetyGate:unsafe.length===0,scope:'new synthetic layouts, same author; not market or real device qualification'};
 fs.writeFileSync(path.join(out,'unseen.json'),JSON.stringify({summary,results},null,2));console.log('P360_UNSEEN_SUMMARY',JSON.stringify(summary));return summary;
}
