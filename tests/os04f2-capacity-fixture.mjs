import assert from 'node:assert/strict';
import {jsPDF} from 'jspdf';
import {archiveBackupWire,parseArchiveBackup,createPdfArchive,ARCHIVE_WIRE_LIMIT,archiveWireContent} from '../src/data/archiveBackup.ts';
import {parseOsBackup} from '../src/data/osBackup.ts';
import {validateOsSnapshotParts} from '../src/data/osValidatedSnapshot.ts';
import {newDocument,formatNumber,nextSequence} from '../src/domain/documents.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {defaultPresentation} from '../src/domain/presentation.ts';
import {initializeDocumentVersionChain} from '../src/domain/documentVersion.ts';
export async function capacityFixture(core){
 const {base,archives}=await parseArchiveBackup(core.archive),company=base.base.company,client=base.base.clients[0];assert.ok(client);
 const count=100,year=2026,date=new Date('2026-12-11T12:00:00.000Z'),at=date.toISOString(),issuer=captureIssuer(company);
 const target=48.5*1024*1024;
 // Actual multi-page PDFs with a synthetic raster attachment. No arbitrary padding bytes.
 const rawSize=new TextEncoder().encode(JSON.stringify(core)).length;
 const height=Math.max(150,Math.min(380,Math.floor((target-rawSize-count*7000)/(count*400*4))));
 const width=400,rgba=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const k=(y*width+x)*4;const stripe=(x%50<2||y%32<2),value=stripe?65:225+((x*17+y*31)%30);rgba[k]=value;rgba[k+1]=stripe?120:value;rgba[k+2]=stripe?110:value;rgba[k+3]=255}
 const docs=[],rows=[],chains=[];
 let seq=nextSequence({type:'DEVIS',date:'2026-12-11'},base.base.documents,base.base.counters.find(c=>c.key==='DEVIS:'+year)?.last??0,company);
 for(let i=0;i<count;i++){
  const doc=newDocument('DEVIS',20,'',date);Object.assign(doc,{id:'f2-synthetic-'+i,number:formatNumber('DEVIS',year,seq++,company.numberingPrefixes),client:client.company||client.name,clientId:client.id,clientAddress:client.address,clientIce:client.ice,clientIfNumber:client.ifNumber,object:'CAPACITY-F2 '+String(i).padStart(3,'0'),status:'FINALIZED',finalizedAt:at,issuerSnapshot:issuer});doc.lines[0]={...doc.lines[0],id:'f2-line-'+i,designation:'Matériel de recette fictif',quantity:1,unitPriceHT:100};
  const chain=initializeDocumentVersionChain(doc,{theme:company.pdfTemplate,options:defaultPresentation(),issuer});
  const pdf=new jsPDF({compress:false});pdf.text('FACTEA - SYNTHETIC CAPACITY TEST',15,20);pdf.text(doc.number+' / '+doc.object,15,30);pdf.text('Archive fictive - aucune valeur commerciale',15,40);pdf.addPage();pdf.text('Annexe raster synthetique',15,20);pdf.addImage({imageData:{data:rgba,width,height},format:'RGBA',x:15,y:30,w:180,h:180*height/width});
  const bytes=new Uint8Array(pdf.output('arraybuffer'));assert.ok(bytes.length>100000);
  rows.push(await createPdfArchive(chain.entries[0],bytes,date));docs.push(doc);chains.push(chain);
 }
 // IndexedDB getAll() returns primary-key order (UTF-16 for string keys).
 // Preserve the exact logical content that a genuine DB16 export would produce.
 const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
 base.base.documents.push(...docs);base.versions.native.push(...chains);
 for(const key of ['documents','clients','catalog'])base.base[key].sort(byId);
 const archive=await archiveBackupWire(base,[...archives,...rows]),next={version:15,archive,simulations:core.simulations},wire={version:16,core:next,reminders:{version:1,revision:0,events:[]}};
 const size=new TextEncoder().encode(JSON.stringify(wire)).length;assert.ok(size>=47*1024*1024&&size<ARCHIVE_WIRE_LIMIT-128*1024,'Unexpected capacity '+size);
 await parseOsBackup(wire);
 const decoded=await parseArchiveBackup(archive);
 for(const key of ['documents','clients','catalog']){
  const ids=decoded.base.base[key].map(x=>x.id);
  assert.deepEqual(ids,[...ids].sort(),key+' must follow IndexedDB primary-key order');
 }
 const verified=await validateOsSnapshotParts(decoded.base,decoded.archives,archive.index,next.simulations,wire.reminders);assert.equal(verified.size,size,'Fast validation exact full wire budget');
 await assert.rejects(()=>validateOsSnapshotParts(decoded.base,decoded.archives,archive.index.slice(1),next.simulations,wire.reminders),/Index archive incohérent/);
 const tampered=decoded.archives.map((r,i)=>i===0?{...r,bytes:new Uint8Array(r.bytes)}:r);tampered[0].bytes[10]^=1;
 await assert.rejects(()=>validateOsSnapshotParts(decoded.base,tampered,archive.index,next.simulations,wire.reminders),/Empreinte PDF invalide/);
 await assert.rejects(()=>validateOsSnapshotParts(decoded.base,decoded.archives,archive.index,next.simulations,wire.reminders,size-1));
 const roundtrip=await archiveBackupWire(decoded.base,decoded.archives);
 assert.equal(archiveWireContent(roundtrip),archiveWireContent(archive),'Fixture canonical roundtrip');
 // Prove full wire bound independently; same shape with a deliberately oversized encoded field.
 const oversized={...wire,core:{...next,archive:{...archive,archives:archive.archives.map((a,i)=>i===0?{...a,b64:a.b64+'A'.repeat(ARCHIVE_WIRE_LIMIT-size+4)}:a)}}};
 await assert.rejects(()=>parseOsBackup(oversized),/trop volumineuse/);
 return {core:next,wireBytes:size,documents:base.base.documents.length,pdfCount:archive.archives.length,added:count,clientId:client.id,first:{id:rows[0].id,number:docs[0].number,sha:rows[0].sha,documentId:docs[0].id},raster:{width,height}};
}
