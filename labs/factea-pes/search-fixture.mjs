import assert from 'node:assert/strict';
import {parseArchiveBackup,archiveBackupWire} from '../../src/data/archiveBackup.ts';
import {newDocument,formatNumber,nextSequence} from '../../src/domain/documents.ts';
import {captureIssuer} from '../../src/domain/issuer.ts';
import {defaultPresentation} from '../../src/domain/presentation.ts';
import {initializeDocumentVersionChain} from '../../src/domain/documentVersion.ts';
import {parseOsBackup} from '../../src/data/osBackup.ts';
export async function searchFixture(core,reminders){
 const {base,archives}=await parseArchiveBackup(core.archive),b=base.base,company=b.company,client=b.clients[0];assert.ok(client);assert.ok(b.documents.length<1000);
 const date=new Date('2026-12-11T12:00:00.000Z'),at=date.toISOString(),year=2026;
 const count=1000-b.documents.length,seq=nextSequence({type:'FACTURE',date:'2026-12-11'},b.documents,b.counters.find(c=>c.key==='FACTURE:'+year)?.last??0,company);
 const number=formatNumber('FACTURE',year,seq,company.numberingPrefixes),issuer=captureIssuer(company);
 for(let i=0;i<count;i++){
  const doc=newDocument(i===0?'FACTURE':'DEVIS',20,'',date);
  Object.assign(doc,{id:'pes-search-doc-'+String(i).padStart(4,'0'),client:client.company||client.name,clientId:client.id,clientAddress:client.address,clientIce:client.ice,clientIfNumber:client.ifNumber,object:'PES recherche fictive '+i});
  doc.lines[0]={...doc.lines[0],id:'pes-search-line-'+i,designation:'Article fictif',quantity:2,unitPriceHT:150};
  if(i===0){Object.assign(doc,{number,status:'FINALIZED',finalizedAt:at,issuerSnapshot:issuer});base.versions.native.push(initializeDocumentVersionChain(doc,{theme:company.pdfTemplate,options:defaultPresentation(),issuer}));}
  b.documents.push(doc);
 }
 b.documents.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const key='FACTURE:'+year,old=b.counters.find(c=>c.key===key);if(old)old.last=seq;else b.counters.push({key,last:seq});
 const wire=await parseOsBackup({version:16,core:{...core,archive:await archiveBackupWire(base,archives)},reminders});
 return {wire,number,id:'pes-search-doc-0000'};
}
