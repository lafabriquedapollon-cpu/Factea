import fs from 'node:fs';import assert from 'node:assert/strict';import{createHash}from'node:crypto';import{createRequire}from'node:module';import{createServer}from'vite';
const dir=process.env.CORPUS,out=process.env.PROOF;assert(dir&&out);fs.mkdirSync(out,{recursive:true});
const hashes=JSON.parse(fs.readFileSync(dir+'/manifest.json','utf8')),hash=b=>createHash('sha256').update(b).digest('hex');
const engines=createRequire(import.meta.url)(process.env.PW_PATH),origin='http://127.0.0.1:18765',vite=await createServer({server:{host:'127.0.0.1',port:18765,strictPort:true,hmr:false}});
const pdfTruth={client:'Residence Exemple',object:'Amenagement salon',date:'2026-12-02',totals:[2203,413.3,2616.3],lines:[['Fauteuil lounge','Piece',4,350,20,5],['Rideau sur mesure','Metre',2.5,240,20,0],['Housse de coussin','Piece',6,45.5,10,0]]};
const xTruth={client:'Maison Exemple',object:'Mobilier de terrasse',date:'2026-12-02',totals:[4946.5,877.3,5823.8],lines:[['Table de jardin','Piece',3,875.5,20,0],['Tissu outdoor','Metre',12.5,96,20,0],['Coussin decoratif','Piece',8,140,10,0]]};
const exact=(r,t)=>r.accepted&&r.actual.client===t.client&&r.actual.object===t.object&&r.actual.date===t.date&&JSON.stringify([r.actual.totalHT,r.actual.totalVAT,r.actual.totalTTC])===JSON.stringify(t.totals)&&JSON.stringify(r.actual.lines.map(x=>[x.designation,x.unit,x.quantity,x.unitPriceHT,x.vatRate,x.discountPercent]))===JSON.stringify(t.lines)&&r.actual.type==='DEVIS'&&r.actual.status==='DRAFT'&&r.actual.number===''&&r.actual.payments.length===0;
try{await vite.listen();for(const name of ['chromium','webkit']){const browser=await engines[name].launch();try{
 const ctx=await browser.newContext({serviceWorkers:'block'}),external=[],errors=[],failed=[],results=[];
 await ctx.route('**/*',r=>{const u=r.request().url();if(u.startsWith(origin+'/')||/^(blob:|data:)/.test(u))return r.continue();external.push(u);return r.abort()});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>failed.push(r.failure()?.errorText));
 await page.route(origin+'/parser360-lab.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><title>Two documents lab</title>'}));
 await page.goto(origin+'/parser360-lab.html');await page.evaluate(async()=>{window.L={...await import('/src/import/reader.ts'),...await import('/src/import/quote.ts'),...await import('/src/domain/finance.ts'),...await import('/src/domain/documents.ts')};window.R=await import('/labs/parser360/route-document.mjs');window.N=await import('/labs/parser360/excel-money.mjs')});
 for(const id of ['pdf-test.pdf','excel-test.xlsx','excel-wrong.xlsx','excel-malformed.xlsx']){
  const bytes=fs.readFileSync(dir+'/'+id);assert.equal(hash(bytes),hashes[id]);
  const r=await page.evaluate(async({id,b})=>{const L=window.L,source=await L.readDocument(new File([new Uint8Array(b)],id)),prior=window.R.routeDocument(source,[],null,L),raw=JSON.stringify(source),n=window.N.normalizeExcelMoney(source),candidate=window.R.routeDocument(n.source,[],null,L);return{prior,candidate,changes:n.changes,originalUnchanged:raw===JSON.stringify(source),originalText:source.text}},{id,b:Array.from(bytes)});
  const pass=id==='pdf-test.pdf'?exact(r.prior,pdfTruth)&&exact(r.candidate,pdfTruth)&&r.changes.length===0:id==='excel-test.xlsx'?!r.prior.accepted&&exact(r.candidate,xTruth)&&r.changes.length===5&&r.originalText.includes('2,626.50'):!r.prior.accepted&&!r.candidate.accepted;
  results.push({id,pass:!!pass&&r.originalUnchanged,...r});console.log('P360_TWO_DOCS_CASE',name,id,pass?'PASS':'FAIL',r.prior.accepted,r.candidate.accepted,r.changes.length);
 }
 const summary={engine:name,passed:results.filter(x=>x.pass).length,total:results.length,external,errors,failed,scope:'regenerated synthetic equivalents of user files; actual original bytes previously tested with native reader'};
 fs.writeFileSync(out+'/'+name+'.json',JSON.stringify({summary,results},null,2));console.log('P360_TWO_DOCS_SUMMARY',JSON.stringify(summary));assert.equal(summary.passed,4);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 }finally{await browser.close()}}}finally{await vite.close()}
