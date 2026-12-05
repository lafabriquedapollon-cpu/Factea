import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const dir=process.argv[2];
assert(dir,'archive proof directory required');
const wire=JSON.parse(fs.readFileSync(path.join(dir,'v14-synthetic.json'),'utf8'));
assert.equal(wire.version,14);
assert.equal(wire.base.version,13);
const versions=wire.base.versions;
const entries=new Map([...versions.native,...versions.continuations].flatMap(c=>c.entries.map(e=>[JSON.stringify([c.documentId,e.version]),e])));
assert.equal(wire.archives.length,11);
assert.equal(wire.index.length,11);
const types={FACTURE:'FACTURE',DEVIS:'DEVIS',BL:'BON DE LIVRAISON',BC:'BON DE COMMANDE',PROFORMA:'FACTURE PROFORMA'};
const normalize=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').trim().toUpperCase();
const checks=[];
const hash=b=>createHash('sha256').update(b).digest('hex');
for(const row of wire.archives){
 const e=entries.get(row.id);assert(e,'unknown version');
 const d=e.document,bytes=Buffer.from(row.b64,'base64');
 assert.equal(bytes.toString('base64'),row.b64);
 assert.equal(hash(bytes),row.sha,'archive byte hash');
 const index=wire.index.find(x=>x.id===row.id);
 assert(index);assert.equal(index.sha,row.sha);assert.equal(index.size,bytes.length);
 const output=path.join(dir,'semantic-'+checks.length+'.pdf');
 fs.writeFileSync(output,bytes);
 const raw=execFileSync('pdftotext',['-layout','-enc','UTF-8',output,'-'],{encoding:'utf8',timeout:10000});
 const t=normalize(raw);
 const contains=(s)=>assert(t.includes(normalize(s)),d.type+' V'+e.version+' missing '+s+' extracted: '+t);
 contains(types[d.type]);contains(d.number);contains('DEMO');contains(d.client);contains('Article TEST');contains('Objet');
 assert.equal(d.lines.length,1);assert.equal(d.lines[0].quantity,2);assert.equal(d.lines[0].unitPriceHT,100);
 if(d.type!=='BL'){contains('Total TTC');contains('240,00 MAD');contains('200,00 MAD');}else assert(!t.includes('TOTAL TTC'),'BL with prices disabled must not expose total');
 if(d.type==='PROFORMA')contains('Document commercial non définitif');
 if(e.version===2){
  assert(e.presentation.options.hideDate);
  contains('Date : __________________');contains('COPIE NON DATÉE - NON JUSTIFICATIVE');
  assert(!t.includes(normalize(d.date)),'real date exposed in undated PDF');
  assert.deepEqual(fs.readFileSync(path.join(dir,'viewer-'+d.type+'-v2.pdf')),bytes,'download differs from archive');
 }else{
  assert.equal(e.version,1);contains(d.date);
  assert(!t.includes('COPIE NON DATEE - NON JUSTIFICATIVE'));
 }
 checks.push({type:d.type,client:d.client,number:d.number,version:e.version,sha:row.sha,bytes:bytes.length,text:raw});
}
for(const type of Object.keys(types)){assert.equal(checks.filter(c=>c.type===type&&c.version===2).length,1);assert.equal(checks.filter(c=>c.type===type&&c.version===1).length,type==='BC'?2:1)}
assert.deepEqual(fs.readFileSync(path.join(dir,'reopened.pdf')),fs.readFileSync(path.join(dir,'viewer-FACTURE-v2.pdf')));
fs.writeFileSync(path.join(dir,'semantic-report.json'),JSON.stringify({scope:'Native V1/V2 actual archived bytes and browser downloads; fixture only. Vn bound by index and filename, not asserted printed. Pre-cancellation BC archive preserved. Legacy and combined marks not covered.',checks},null,2));
console.log('U4B2B_SEMANTIC_PASS',checks.length);
