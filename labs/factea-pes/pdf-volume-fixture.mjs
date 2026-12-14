import assert from 'node:assert/strict';
import {parseArchiveBackup,archiveBackupWire} from '../../src/data/archiveBackup.ts';
import {newDocument,newLine,formatNumber,nextSequence} from '../../src/domain/documents.ts';
import {captureIssuer} from '../../src/domain/issuer.ts';
import {defaultPresentation} from '../../src/domain/presentation.ts';
import {initializeDocumentVersionChain} from '../../src/domain/documentVersion.ts';
import {parseOsBackup} from '../../src/data/osBackup.ts';
import {parseDocumentVersionBackup} from '../../src/data/documentVersionBackup.ts';
export async function pdfVolumeFixture(core,reminders){
 const {base,archives}=await parseArchiveBackup(core.archive),b=base.base,company=b.company,client=b.clients[0];assert.ok(client);
 const date=new Date('2026-12-11T12:00:00.000Z'),at=date.toISOString(),year=2026,id='pes-r26-pdf-100-lines';
 assert.ok(b.documents.every(d=>d.id!==id));
 const key='FACTURE:'+year,old=b.counters.find(c=>c.key===key),seq=nextSequence({type:'FACTURE',date:'2026-12-11'},b.documents,old?.last??0,company);
 const number=formatNumber('FACTURE',year,seq,company.numberingPrefixes),issuer=captureIssuer(company),doc=newDocument('FACTURE',20,'',date);
 Object.assign(doc,{id,number,status:'FINALIZED',finalizedAt:at,issuerSnapshot:issuer,client:client.company||client.name,clientId:client.id,clientAddress:client.address,clientIce:client.ice,clientIfNumber:client.ifNumber,object:'Facture fictive PES volume PDF'});
 doc.lines=Array.from({length:100},(_,i)=>({...newLine(20,'pes-r26-line-'+String(i+1).padStart(3,'0')),designation:'PESR26L'+String(i+1).padStart(3,'0')+'X',quantity:2,unitPriceHT:150}));
 b.documents.push(doc);b.documents.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 base.versions.native.push(initializeDocumentVersionChain(doc,{theme:company.pdfTemplate,options:defaultPresentation(),issuer}));
 if(old)old.last=seq;else b.counters.push({key,last:seq});
 const wire=await parseOsBackup({version:16,core:{...core,archive:await archiveBackupWire(base,archives)},reminders});
 const stored=parseDocumentVersionBackup(wire.core.archive.base).base.documents.find(x=>x.id===id);
 assert.deepEqual(stored.lines,doc.lines);assert.equal(stored.number,number);assert.equal(stored.status,'FINALIZED');
 return {wire,id,number,lines:stored.lines};
}
