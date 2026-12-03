import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const sha=b=>createHash('sha256').update(b).digest('hex');
const keys=['id','type','number','date','showDateOnPdf','client','clientId','clientAddress','clientIce','clientIfNumber','object','objectMarks','blShowPrices','globalDiscountPercent','dueDate','sourceDocumentId','finalizedAt','lines','issuerSnapshot'];
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const sourceHash=d=>sha(canonical(Object.fromEntries(keys.map(k=>[k,d[k]??null]))));
function pack(bytes,source){
 if(!Buffer.isBuffer(bytes)||bytes.length<5||bytes.length>5_000_000||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('PDF bounds');
 if(!source.issuerSnapshot||!source.number||!['FACTURE','BL'].includes(source.type)||!['FINALIZED','PAID'].includes(source.status))throw Error('source not eligible');
 return {sourceHash:sourceHash(source),pdfHash:sha(bytes),byteLength:bytes.length,pdfBase64:bytes.toString('base64')};
}
function verify(entry,source){
 if(!entry||!source||!Number.isSafeInteger(entry.byteLength)||entry.byteLength<5||entry.byteLength>5_000_000||typeof entry.pdfBase64!=='string'||entry.pdfBase64.length!==4*Math.ceil(entry.byteLength/3)||entry.sourceHash!==sourceHash(source))throw Error('archive mismatch');
 const b=Buffer.from(entry.pdfBase64,'base64');
 if(b.toString('base64')!==entry.pdfBase64||b.length!==entry.byteLength||sha(b)!==entry.pdfHash||b.subarray(0,5).toString()!=='%PDF-')throw Error('PDF integrity');
 return b;
}
const root=process.argv[2];const reports=[];let checks=0;
for(const type of ['FACTURE','BL'])for(const position of ['above','below']){
 const bytes=readFileSync(join(root,type+'-'+position+'.pdf'));
 // Independent synthetic fingerprint fixture; not a claim of source-to-PDF authentication.
 const doc={id:'demo-'+type,type,number:type+'-2026-001',date:'2026-12-03',status:'FINALIZED',showDateOnPdf:true,client:'DEMO',clientId:'c',lines:[{id:'l',quantity:2,unitPriceHT:100,vatRate:20}],issuerSnapshot:{version:1,identity:{name:'FACTEA DEMO',rib:'000000000000000000000001'}},payments:[]};
 const entry=pack(bytes,doc);const restored=JSON.parse(JSON.stringify(entry));
 assert.deepEqual(verify(restored,doc),bytes);checks++;
 assert.deepEqual(verify(restored,{...doc,status:'PAID',payments:[{id:'p',amount:50}],updatedAt:'changed'}),bytes);checks++;
 assert.deepEqual(verify(restored,{...doc,status:'CANCELLED'}),bytes);checks++;
 assert.throws(()=>pack(bytes,{...doc,status:'CANCELLED'}));checks++;
 assert.throws(()=>pack(bytes,{...doc,issuerSnapshot:undefined}));checks++;
 assert.throws(()=>verify(restored,{...doc,date:'2026-12-04'}));checks++;
 assert.throws(()=>verify(restored,{...doc,lines:[{...doc.lines[0],quantity:3}]}));checks++;
 assert.throws(()=>verify(restored,{...doc,issuerSnapshot:{...doc.issuerSnapshot,identity:{name:'OTHER'}}}));checks++;
 const corrupted=Buffer.from(bytes);corrupted[20]^=1;
 assert.throws(()=>verify({...restored,pdfBase64:corrupted.toString('base64')},doc));checks++;
 assert.throws(()=>verify({...restored,pdfHash:'0'.repeat(64)},doc));checks++;
 assert.throws(()=>verify({...restored,byteLength:restored.byteLength+1},doc));checks++;
 assert.throws(()=>verify({...restored,pdfBase64:restored.pdfBase64+' '},doc));checks++;
 reports.push({type,position,byteLength:entry.byteLength,pdfHash:entry.pdfHash,base64Length:entry.pdfBase64.length});
}
console.log(JSON.stringify({node:process.version,checks,pdfs:reports},null,2));
