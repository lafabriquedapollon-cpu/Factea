import assert from 'node:assert/strict';
import {restorationFixture} from './restore-fixture.mjs';
import {parseArchiveBackup,archiveBackupWire} from '../../src/data/archiveBackup.ts';
import {parseOsBackup} from '../../src/data/osBackup.ts';
import {parseBusinessState} from '../../src/data/businessState.ts';
import {newDocument,newLine,formatNumber,nextSequence} from '../../src/domain/documents.ts';
import {captureIssuer} from '../../src/domain/issuer.ts';
import {defaultPresentation} from '../../src/domain/presentation.ts';
import {initializeDocumentVersionChain} from '../../src/domain/documentVersion.ts';
import {proposeDelivery} from '../../src/domain/stockDelivery.ts';

export async function creditFixture(core,reminders,full){
 const prior=await restorationFixture(core,reminders,true);
 const {base,archives}=await parseArchiveBackup(prior.core.archive),b=base.base,c=b.company,client=b.clients[0],s=b.business;
 assert.ok(client&&s?.valuation);
 const day='2026-12-14',now=new Date(day+'T12:00:00.000Z'),stamp=now.toISOString(),issuer=captureIssuer(c);
 function add(type,source){
  const id='pes-r69-'+type.toLowerCase(),key=type+':2026',counter=b.counters.find(x=>x.key===key);
  assert.ok(!b.documents.some(x=>x.id===id));
  const seq=nextSequence({type,date:day},b.documents,counter?.last??0,c),number=formatNumber(type,2026,seq,c.numberingPrefixes);
  const d={...newDocument(type,20,source,now),id,date:day,number,status:full&&type==='FACTURE'?'PAID':'FINALIZED',finalizedAt:stamp,issuerSnapshot:issuer,client:client.company||client.name,clientId:client.id,clientAddress:client.address,clientIce:client.ice,clientIfNumber:client.ifNumber,object:'Vente fictive PES R69',
   lines:[{...newLine(20,id+'-line'),unit:'Pièce',designation:'PES restauration article fictif',quantity:20,unitPriceHT:150}]};
  if(type==='FACTURE'){d.payments=[{id:'pes-r69-payment',amount:full?3600:1200,date:day,createdAt:stamp,method:'CASH',note:'Fictif'}];if(full)d.paidAt=stamp;}
  b.documents.push(d);base.versions.native.push(initializeDocumentVersionChain(d,{theme:c.pdfTemplate,options:defaultPresentation(),issuer}));
  if(counter)counter.last=seq;else b.counters.push({key,last:seq});
  return d;
 }
 const bl=add('BL',''),invoice=add('FACTURE',bl.id);
 b.documents.sort((x,y)=>x.id.localeCompare(y.id));b.catalog.sort((x,y)=>x.id.localeCompare(y.id));b.counters.sort((x,y)=>x.key.localeCompare(y.key));
 const next=proposeDelivery(s.profile,s.stock,s.valuation.register,{profileRevision:s.profile.revision,stockRevision:s.stock.revision,valueRevision:s.valuation.register.revision},{
  kind:'DELIVERY',documentId:bl.id,lineId:bl.lines[0].id,movement:{kind:'OUT',id:'pes-r69-delivery',articleId:'pes-restore-stock-01',date:day,quantityMilli:20000,reason:'Livraison fictive PES R69'},
 },b.catalog,b.documents,day);
 b.business=parseBusinessState({...s,stock:next.stock,valuation:{...s.valuation,register:next.register}},b.catalog);
 const wire=await parseOsBackup({...prior,core:{...prior.core,archive:await archiveBackupWire(base,archives)}});
 return {wire,invoice,bl};
}
