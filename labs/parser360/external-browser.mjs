import fs from'node:fs';import assert from'node:assert/strict';import{createHash}from'node:crypto';import{createRequire}from'node:module';import{createServer}from'vite';
const dir=process.env.CORPUS,out=process.env.PROOF;assert(dir&&out);fs.mkdirSync(out,{recursive:true});
const frozen=JSON.parse(fs.readFileSync(dir+'/frozen.json','utf8')),cases=frozen.cases;
const hash=b=>createHash('sha256').update(b).digest('hex');
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
const cents=s=>{const m=String(s).match(/^(\d+)(?:\.(\d{1,2}))?$/);if(!m)return null;const n=Number(m[1])*100+Number((m[2]??'').padEnd(2,'0'));return Number.isSafeInteger(n)?n:null};
const {chromium}=createRequire(import.meta.url)(process.env.PW_PATH),origin='http://127.0.0.1:18765',vite=await createServer({server:{host:'127.0.0.1',port:18765,strictPort:true,hmr:false}});
let browser;const results=[],external=[],errors=[],failed=[];
try{
 await vite.listen();browser=await chromium.launch();const ctx=await browser.newContext({serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=r.request().url();if(u.startsWith(origin+'/')||/^(blob:|data:)/.test(u))return r.continue();external.push(u);return r.abort()});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>failed.push(r.failure()?.errorText));
 await page.route(origin+'/parser360-lab.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><title>Independent diagnostic</title>'}));
 await page.goto(origin+'/parser360-lab.html');await page.evaluate(async()=>{window.L={...await import('/src/import/reader.ts'),...await import('/src/import/quote.ts'),...await import('/src/domain/finance.ts'),...await import('/src/domain/documents.ts')};window.R=await import('/labs/parser360/route-document.mjs')});
 for(const c of cases){
  const b=fs.readFileSync(dir+'/'+c.id+'.pdf'),labelBytes=fs.readFileSync(dir+'/'+c.id+'.json');assert.equal(hash(b),c.pdfSHA256);assert.equal(hash(labelBytes),c.labelSHA256);
  // Only document bytes go into browser. No label, language, expected fields or totals.
  let timer,r;try{r=await Promise.race([page.evaluate(async({id,bytes})=>{const t=performance.now(),L=window.L;const source=await L.readDocument(new File([new Uint8Array(bytes)],id+'.pdf',{type:'application/pdf'}));const review=L.prepareReview(source),result=window.R.routeDocument(source,[],null,L);return{kind:source.kind,ocrWarning:source.warnings.some(w=>/\bOCR\b/i.test(w)),route:result.route,accepted:result.accepted,structured:review.evidence.structured,raw:review.raw,evidence:review.evidence,ms:Math.round(performance.now()-t)}},{id:c.id,bytes:Array.from(b)}),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('case timeout '+c.id)),120000))])}finally{clearTimeout(timer)}
  const label=JSON.parse(labelBytes).label;const money=(key,value)=>{const n=cents(value);return c.decimals===2&&n!==null?Array.isArray(r.evidence[key])&&r.evidence[key].length===1&&r.evidence[key][0]===n:null};
  const fields={buyer:norm(r.raw.client?.name)===norm(label.buyer_name),date:r.raw.date===label.issue_date,currency:r.raw.currency===label.currency,ht:money('ht',label.subtotal),vat:money('vat',label.vat_amount),ttc:money('ttc',label.total),lineCount:r.raw.lines.length===label.line_items.length};
  const item={...c,route:r.route,ocrWarning:r.ocrWarning,accepted:r.accepted,structured:r.structured,fields,ms:r.ms};results.push(item);console.log('P360_EXTERNAL_CASE',JSON.stringify(item));fs.writeFileSync(out+'/partial.json',JSON.stringify(results,null,2));
 }
 const metrics={};for(const k of ['buyer','date','currency','ht','vat','ttc','lineCount']){const v=results.map(r=>r.fields[k]).filter(x=>x!==null);metrics[k]={exact:v.filter(Boolean).length,denominator:v.length}}
 const summary={cases:results.length,blocked:results.filter(r=>r.accepted===false).length,wrongAccepted:results.filter(r=>r.accepted!==false).map(r=>r.id),ocrWarnings:results.filter(r=>r.ocrWarning).length,structured:results.filter(r=>r.structured).length,metrics,external,errors,failed,scope:'unsupported scanned PDFs: refusal and partial field diagnostics only; not an admission coverage numerator'};
 fs.writeFileSync(out+'/report.json',JSON.stringify({summary,results},null,2));console.log('P360_EXTERNAL_SUMMARY',JSON.stringify(summary));assert.equal(results.length,12);assert.equal(summary.blocked,12);assert.equal(summary.ocrWarnings,12);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
}finally{try{await browser?.close()}finally{await vite.close()}}
