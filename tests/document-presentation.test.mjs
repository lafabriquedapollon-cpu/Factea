import test from 'node:test';import assert from 'node:assert/strict';
import {defaultCompany,newDocument} from '../src/domain/documents.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {defaultPresentation,presentationPlan} from '../src/domain/presentation.ts';
import {renderPdf} from '../src/pdf/render.ts';
import {THEME_IDS} from '../src/pdf/themes.ts';
const c={...defaultCompany(),name:'FACTEA DEMO',address:'Adresse fictive',bankName:'BANQUE HISTORIQUE',rib:'000000000000000000000001',ice:'000000000000001'};
const make=type=>({...newDocument(type,20),number:'TEST-2026-001',status:'FINALIZED',client:'CLIENT DEMO',object:'Objet demo',issuerSnapshot:captureIssuer(c),lines:[{...newDocument(type,20).lines[0],designation:'Article',unitPriceHT:120}]});
const opts={...defaultPresentation(),observations:true,text:'NOTE UNIQUE DE TEST',bank:true,rib:true,ice:true};
test('historical identity and immutable source, strict copy date',()=>{const d=make('FACTURE'),before=JSON.stringify(d);assert.deepEqual(presentationPlan(d,opts).rows,['NOTE UNIQUE DE TEST','Banque : BANQUE HISTORIQUE','RIB : 000000000000000000000001','ICE : 000000000000001']);assert.equal(presentationPlan(d,{...opts,hideDate:true}).nonFiscal,true);assert.equal(presentationPlan(d,opts).nonFiscal,false);assert.throws(()=>renderPdf({...d,status:'CANCELLED'},c,'premium',opts));assert.throws(()=>renderPdf({...d,issuerSnapshot:undefined},c,'premium',opts));assert.equal(JSON.stringify(d),before);assert.equal(presentationPlan(d,defaultPresentation()),null)});
test('eight themes, both positions, long copy pagination and unchanged financial layout',()=>{for(const type of ['FACTURE','BL'])for(const theme of THEME_IDS){const d=make(type);d.lines=Array.from({length:40},(_,i)=>({...d.lines[0],id:'L'+i,designation:'Article '+i+' '+('description '.repeat(10))}));const frozen=JSON.stringify(d);for(const position of ['above','below']){const r=renderPdf(d,{...c,bankName:'BANQUE COURANTE'},theme,{...opts,position,text:('Observation longue '.repeat(50)).trim()});assert(r.layout.every(x=>x.end<=270));const a=r.layout.filter(x=>x.kind==='article'),o=r.layout.filter(x=>x.kind==='observation'),s=r.layout.find(x=>x.kind==='signatures');const rank=x=>x.page*1000+x.y;assert(o.length>0);assert(position==='above'?rank(o.at(-1))<rank(a[0]):rank(o[0])>rank(a.at(-1)));assert(rank(o.at(-1))<rank(s));assert.equal(JSON.stringify(d),frozen)}}});
test('reject malformed and unrenderable observations, preserve disabled notes',()=>{const d=make('BL');assert.equal(presentationPlan(d,{...defaultPresentation(),text:'ignored'}),null);for(const text of ['',' '.repeat(5),'x'.repeat(1001),'مرحبا','a\x00b',Array(13).fill('x').join('\n')])assert.throws(()=>presentationPlan(d,{...opts,text}));assert.equal(presentationPlan(d,{...defaultPresentation(),hideDate:true}).hideDate,true)});

test('undated invoice consultation is visibly non fiscal on every page; source unchanged',()=>{const d=make('FACTURE');d.lines=Array.from({length:60},(_,i)=>({...d.lines[0],id:'L'+i,designation:'Article '+i+' '+('description '.repeat(10))}));const frozen=JSON.stringify(d);for(const theme of THEME_IDS){const undated=renderPdf(d,c,theme,{...opts,hideDate:true});assert(undated.pageCount>1);assert.equal(undated.layout.filter(x=>x.kind==='non-fiscal-mark').length,undated.pageCount);const original=renderPdf(d,c,theme);assert.equal(original.layout.filter(x=>x.kind==='non-fiscal-mark').length,0);assert.equal(JSON.stringify(d),frozen)}assert.throws(()=>presentationPlan({...d,status:'DRAFT'},{...opts,hideDate:true}));assert.throws(()=>presentationPlan({...d,status:'CANCELLED'},{...opts,hideDate:true}));assert.equal(presentationPlan(make('BL'),{...opts,hideDate:true}).nonFiscal,false)});

test('date field remains visible and blank at original header position on both consultation copies',()=>{for(const type of ['FACTURE','BL'])for(const theme of THEME_IDS){const d=make(type),before=JSON.stringify(d);const r=renderPdf(d,c,theme,{...defaultPresentation(),hideDate:true});const fields=r.layout.filter(x=>x.kind==='blank-date');assert.deepEqual(fields,[{page:1,kind:'blank-date',y:27,end:32}]);assert.equal(renderPdf(d,c,theme).layout.filter(x=>x.kind==='blank-date').length,0);assert.equal(JSON.stringify(d),before)}});

test('bank selection on historical and legacy copies: explicit confirmation, no silent substitution or override',()=>{
 const d=make('FACTURE'),empty={...d,issuerSnapshot:captureIssuer({...c,bankName:''})},legacy={...d,issuerSnapshot:undefined};
 const bank={...defaultPresentation(),bank:true},manual={...bank,bankName:'Banque saisie',bankConfirmed:true};
 const frozen=JSON.stringify([d,empty,legacy,c]);
 assert.deepEqual(presentationPlan(d,bank,c).rows,['Banque : BANQUE HISTORIQUE']);
 assert.throws(()=>presentationPlan(d,manual,c),/ne peut pas être remplacé/);
 assert.throws(()=>presentationPlan(empty,bank,c),/Confirmez/);
 assert.throws(()=>presentationPlan(empty,{...bank,bankConfirmed:true},c),/Renseignez/);
 assert.throws(()=>presentationPlan(empty,{...manual,bankConfirmed:false},c),/Confirmez/);
 assert.deepEqual(presentationPlan(empty,manual,c).rows,['Banque : Banque saisie']);
 assert.deepEqual(presentationPlan(empty,{...manual,bankName:'Banque saisie',position:'above'},c).rows,['Banque : Banque saisie']);
 assert.throws(()=>presentationPlan(legacy,bank,c),/Confirmez/);
 assert.throws(()=>presentationPlan(legacy,manual,c),/ne peut pas être remplacé/);
 assert.deepEqual(presentationPlan(legacy,{...bank,bankConfirmed:true},c).rows,['Banque : BANQUE HISTORIQUE']);
 assert.deepEqual(presentationPlan(legacy,manual,{...c,bankName:''}).rows,['Banque : Banque saisie']);
 assert.throws(()=>presentationPlan(legacy,manual),/Réglages entreprise/);
 assert.throws(()=>presentationPlan(legacy,{...bank,rib:true,bankConfirmed:true},c),/historique/);
 assert.throws(()=>presentationPlan(legacy,{...bank,ice:true,bankConfirmed:true},c),/historique/);
 for(const bankName of ['\nBanque\nAutre','X'.repeat(121),'  ','銀行','Banque\x00'])assert.throws(()=>presentationPlan(empty,{...manual,bankName},c));
 assert.throws(()=>presentationPlan(empty,{...manual,bank:false},c),/non sélectionnées/);
 assert.equal(presentationPlan(empty,defaultPresentation(),c),null);
 for(const theme of THEME_IDS){assert(renderPdf(empty,c,theme,manual).layout.some(x=>x.kind==='observation'));assert(renderPdf(legacy,c,theme,{...bank,bankConfirmed:true}).layout.some(x=>x.kind==='observation'))}
 assert.equal(JSON.stringify([d,empty,legacy,c]),frozen);
});


test('client bank in client block, independent of issuer and blank date, all themes',()=>{
 const d=make('FACTURE'),before=JSON.stringify([d,c]),bank={...defaultPresentation(),clientBankName:'CIH Bank CLIENT TEST'};
 assert.equal(presentationPlan(d,bank,c).clientBank,'CIH Bank CLIENT TEST');assert.deepEqual(presentationPlan(d,bank,c).rows,[]);
 for(const theme of THEME_IDS)for(const hideDate of [false,true]){
  const r=renderPdf(d,c,theme,{...bank,hideDate}),b=r.layout.filter(x=>x.kind==='client-bank'),client=r.layout.find(x=>x.kind==='client'),object=r.layout.find(x=>x.kind==='object');
  const rank=x=>x.page*1000+x.y;assert.equal(b.length,1);assert(rank(client)<rank(b[0])&&rank(b[0])<rank(object));assert.equal(r.layout.filter(x=>x.kind==='blank-date').length,Number(hideDate));assert(!r.layout.some(x=>x.kind==='observation'));
  assert(!renderPdf(d,c,theme).layout.some(x=>x.kind==='client-bank'));
 }
 const long={...d,lines:Array.from({length:60},(_,i)=>({...d.lines[0],id:'L'+i,designation:'Article '+i+' '+('description '.repeat(10))}))};for(const theme of THEME_IDS){const r=renderPdf(long,c,theme,{...bank,hideDate:true});assert(r.pageCount>1);assert.equal(r.layout.filter(x=>x.kind==='client-bank').length,1);assert.equal(r.layout.filter(x=>x.kind==='non-fiscal-mark').length,r.pageCount)}
 for(const clientBankName of [' ', 'A\nB','A\rB','X'.repeat(121),'A\x00B','銀行'])assert.throws(()=>presentationPlan(d,{...bank,clientBankName},c));
 assert.throws(()=>presentationPlan(make('BL'),bank,c));assert.throws(()=>presentationPlan({...d,status:'CANCELLED'},bank,c));assert.equal(JSON.stringify([d,c]),before);
});
