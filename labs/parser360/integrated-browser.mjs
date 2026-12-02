// Isolated cross-route browser qualification; no product UI, persistence, or ASR.
import assert from 'node:assert/strict';import fs from 'node:fs';
export async function runIntegrated(page,out,engine){
 const report=await page.evaluate(async()=>{
  const L={...window.lab,...await import('/src/domain/documents.ts')};
  const M=await import('/labs/parser360/message-review.mjs'),G=await import('/labs/parser360/guided-review.mjs');
  const R=window.routeLab, results=[];
  const draftOK=d=>d?.type==='DEVIS'&&d.status==='DRAFT'&&d.number===''&&d.payments.length===0;
  const totalsOK=(r,t)=>r.accepted&&draftOK(r.actual)&&[r.totals.totalHT,r.totals.totalVAT,r.totals.totalTTC].every((v,i)=>v===t[i]);
  const test=async(id,fn)=>{try{results.push({id,pass:!!(await fn())})}catch(e){results.push({id,pass:false,error:String(e)})}};
  // Unseen lexical combinations, non-fixture IDs. Human confirmations are simulated.
  const cat=[{id:'a-012',designation:'Rideau',unit:'Pièce'},{id:'b-234',designation:'Velours',unit:'Mètre'},{id:'c-456',designation:'Coussin',unit:'Unité'}];
  // Use exact singular designation for Rideau; irregular plurals need separate review.
  const msg='4 rideau 75 DH HT par pièce et 2,5 mètres de velours 120 DH HT par mètre';
  function confirm(original,catalog=cat){
   const p=M.inspectMessage(original,catalog);if(p.status!=='CONFIRMATION_REQUIRED')return{p};
   const input={snapshot:p.snapshot,transcriptReviewed:true,currencyConfirmed:true,noAdditionalDiscountConfirmed:true,client:'CLIENT EVAL',object:'LOT EVAL',date:'2026-12-02',rows:p.lines.map((l,i)=>({key:l.key,confirmed:true,unitHTConfirmed:true,vatConfirmed:true,unitPriceHT:l.quotedAmount,vatRate:i?10:20}))};
   const review=M.prepareMessageReview(original,catalog,input,L);
   const approval={snapshot:review.snapshot,calculatedTotalsReviewed:true,createDraftConfirmed:true};
   return{p,input,review,approval,result:M.createMessageDraft(original,catalog,input,approval,L)};
  }
  await test('text-mixed-vat-two-lines',()=>{const x=confirm(msg);return totalsOK(x.result,[600,90,690])&&x.result.actual.lines.length===2&&x.result.provenance.totalsOrigin==='CALCULATED_NOT_SOURCE'});
  await test('text-darija-generic-catalog',()=>totalsOK(confirm('3afak jouj coussins b miya dirham HT l piece').result,[200,40,240]));
  await test('text-ambiguous-price',()=>{const x=confirm('4 rideau a 75 dirhams');return x.p.lines[0].unitPriceHT===null&&totalsOK(x.result,[300,60,360])&&x.result.provenance.lines[0].unitPriceOrigin==='USER_CONFIRMED_UNIT_HT'});
  await test('text-no-approval',()=>{const x=confirm(msg);return !M.createMessageDraft(msg,cat,x.input,null,L).accepted});
  await test('text-stale-approval',()=>{const x=confirm(msg);return !M.createMessageDraft(msg,cat,{...x.input,object:'OTHER'},x.approval,L).accepted});
  await test('text-stale-catalog',()=>{const x=confirm(msg);return !M.createMessageDraft(msg,cat.map(c=>c.id==='a-012'?{...c,designation:'Rideau opaque'}:c),x.input,x.approval,L).accepted});
  await test('text-negation',()=>M.inspectMessage('ما بغيتش 2 coussins 100 DH HT par pièce',cat).status==='REVIEW_REQUIRED');
  await test('text-fractional-piece',()=>M.inspectMessage('2,5 coussins 100 DH HT par pièce',cat).status==='REVIEW_REQUIRED');
  await test('text-unsupported-currency',()=>M.inspectMessage('2 coussins 100 EUR HT par pièce',cat).status==='REVIEW_REQUIRED');
  await test('text-unrecognized-clause',()=>M.inspectMessage(msg+' et livraison gratuite',cat).status==='REVIEW_REQUIRED');
  // Actual local file read, explicit document route. Never silently interpret
  // malformed file contents as a natural-language order.
  const rows=[['Client','CLIENT EVAL'],['Objet','LOT EVAL'],['Date','02/12/2026'],['Devise','MAD'],['Designation','Unite','Quantite','PU HT','Total HT','TVA %'],['RIDEAU','Piece','4','75','300','20'],['VELOURS','Metre','2,5','120','300','10'],['Total HT','600'],['Total TVA','90'],['Total TTC','690']];
  const read=async(rows,name='test.txt')=>L.readDocument(new File([rows.map(r=>r.join('\t')).join('\n')],name,{type:'text/plain'}));
  await test('document-reconciled',async()=>{const r=R.routeDocument(await read(rows),[],null,L);return r.accepted&&draftOK(r.actual)&&r.actual.totalHT===600&&r.actual.totalVAT===90&&r.actual.totalTTC===690});
  await test('document-conflicting-client',async()=>!R.routeDocument(await read([['Client','OTHER'],...rows]),[],null,L).accepted);
  await test('document-wrong-total',async()=>!R.routeDocument(await read([...rows.slice(0,-1),['Total TTC','690,01']]),[],null,L).accepted);
  await test('document-no-text-fallback',async()=>!R.routeDocument(await read([[msg]]),[],null,L).accepted);
  await test('audio-unsupported',async()=>{try{await L.readDocument(new File([new Uint8Array([82,73,70,70])],'sample.wav',{type:'audio/wav'}));return false}catch{return true}});
  // Synthetic visual evidence fields in a trusted session, no claim actual pixel reading.
  const s=(value,ocr=value)=>({origin:'SOURCE_TRANSCRIPTION',value,ocr,box:[.1,.1,.2,.2]}),u=value=>({origin:'USER_SUPPLIED',value});
  const guided={sha256:'e'.repeat(64),source:{buyer:s('CLIENT EVAL'),seller:s('SELLER EVAL'),reference:s('BC-EVAL'),sourceDate:s('2026-12-01','01/12/2026'),currency:u('MAD')},object:u('LOT EVAL'),date:u('2026-12-02'),rows:[{article:s('REF-A'),designation:s('RIDEAU'),unit:s('PIE'),quantity:s('4'),unitPriceHT:s('75'),rowTotal:s('300'),vatRate:u('20')},{article:s('REF-B'),designation:s('VELOURS'),unit:s('M'),quantity:s('2,5'),unitPriceHT:s('120'),rowTotal:s('300'),vatRate:u('10')}],totals:{HT:s('600'),VAT:s('90','9O'),TTC:s('690')}};
  const g=G.inspectGuidedReview(guided,L),gc={snapshot:g.snapshot,reviewedKeys:g.fields?.map(f=>f.key),...Object.fromEntries((g.required??[]).map(k=>[k,true]))};
  await test('guided-correction',()=>{const r=G.evaluateGuidedReview(guided,gc,L);return totalsOK(r,[600,90,690])&&r.provenance.fields.some(f=>f.key==='total.VAT'&&f.ocr==='9O'&&f.value==='90')});
  await test('guided-no-confirmation',()=>!G.evaluateGuidedReview(guided,null,L).accepted);
  await test('guided-stale-source',()=>!G.evaluateGuidedReview({...guided,sha256:'f'.repeat(64)},gc,L).accepted);
  await test('guided-stale-field',()=>!G.evaluateGuidedReview({...guided,totals:{...guided.totals,VAT:s('91')}},gc,L).accepted);
  await test('guided-no-computed-source-total',()=>!G.inspectGuidedReview({...guided,totals:{...guided.totals,VAT:u('90')}},L).accepted);
  return{results,passed:results.filter(x=>x.pass).length,total:results.length};
 });
 const proof={engine,...report,scope:'actual browser modules, synthetic inputs and simulated confirmation, not product UI/offline cache/physical device'};
 fs.writeFileSync(out+'/integrated.json',JSON.stringify(proof,null,2));for(const t of report.results)console.log('P360_INTEGRATED_CASE',t.id,t.pass?'PASS':'FAIL',t.error??'');console.log('P360_INTEGRATED_SUMMARY',JSON.stringify({engine,passed:report.passed,total:report.total}));assert.equal(report.total,20);assert.equal(report.passed,20,'integrated qualification failed');return proof;
}
