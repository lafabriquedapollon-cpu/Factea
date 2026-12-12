import {companyScopedFilename} from '../src/domain/osCompanyCatalog.ts';
import test from 'node:test';import assert from 'node:assert/strict';
import {companyDatabase,COMPANY_CATALOG_DB,emptyCompanyCatalog,parseCompanyCatalog,applyCompanyCommand,selectLocalCompany,assertCompanySelection,assertCompanyBinding,assertLegacyCompanyAdoption,MAX_LOCAL_COMPANIES} from '../src/domain/osCompanyCatalog.ts';
import {parseCompanyBackup,admitCompanyBackup,bindLegacyCompanyBackup} from '../src/data/companyBackup.ts';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',tab='33333333-3333-4333-8333-333333333333',tab2='44444444-4444-4444-8444-444444444444',at='2026-12-12T00:00:00.000Z';
const apply=(s,c,ack=true,expected=s.revision)=>applyCompanyCommand(s,expected,c,ack,at);
const reserve=(s,id,origin='NEW')=>apply(s,{kind:'RESERVE',id,label:'Même entreprise',origin});
const ready=(s,id)=>apply(s,{kind:'MARK_READY',id,database:companyDatabase(id)});
const both=()=>ready(reserve(ready(reserve(emptyCompanyCatalog(),a),a),b),b);
test('opaque deterministic DB names, never name or ICE, same company labels allowed',()=>{const s=both();assert.equal(s.companies[0].label,s.companies[1].label);assert.notEqual(companyDatabase(a),companyDatabase(b));assert.notEqual(companyDatabase(a),COMPANY_CATALOG_DB);assert.match(companyDatabase(a),/^factea-docu-lab-os18-[a-z0-9-]{1,48}$/);for(const x of ['facture-pwa-production-r9','../a','ABCDEF01-2345-4678-9ABC-DEF012345678',a.replace('-4','-5'),null])assert.throws(()=>companyDatabase(x));assert.equal(companyDatabase('abcdef01-2345-4678-9abc-def012345678'),'factea-docu-lab-os18-company-abcdef01-2345-4678-9abc-def012345678');assert.deepEqual(parseCompanyCatalog(JSON.parse(JSON.stringify(s))),s)});
test('reserve then admit explicitly, CAS, no pending access or accidental duplicate',()=>{const s=reserve(emptyCompanyCatalog(),a);assert.throws(()=>selectLocalCompany(s,a,tab,1,true));assert.throws(()=>apply(s,{kind:'MARK_READY',id:a,database:companyDatabase(b)}));assert.throws(()=>apply(s,{kind:'MARK_READY',id:a,database:companyDatabase(a)},false));assert.throws(()=>apply(s,{kind:'MARK_READY',id:a,database:companyDatabase(a)},true,0));assert.throws(()=>reserve(s,a));const n=ready(s,a);assert.equal(n.revision,2);assert.equal(s.companies[0].state,'PENDING');assert.throws(()=>ready(n,a));assert.throws(()=>selectLocalCompany(n,a,tab,1,false));assert.equal(selectLocalCompany(n,a,tab,1,true).database,companyDatabase(a));});
test('selection binds current partition, catalog version, tab and epoch',()=>{const s=both(),x=selectLocalCompany(s,a,tab,1,true);assert.deepEqual(assertCompanySelection(s,x,x),x);for(const y of [selectLocalCompany(s,b,tab,2,true),selectLocalCompany(s,a,tab2,1,true),selectLocalCompany(s,a,tab,2,true),{...x,database:companyDatabase(b)},{...x,catalogRevision:0},{...x,extra:true}])assert.throws(()=>assertCompanySelection(s,x,y));const n=apply(s,{kind:'RENAME',id:a,label:'Renommée'});assert.equal(n.companies[0].id,a);assert.throws(()=>assertCompanySelection(n,x,x));assert.equal(selectLocalCompany(n,a,tab,3,true).database,x.database);});
test('legacy device adoption explicit once, never ready or another company',()=>{const s=reserve(emptyCompanyCatalog(),a,'LEGACY_DEVICE');assert.equal(assertLegacyCompanyAdoption(s,a,true),a);assert.throws(()=>assertLegacyCompanyAdoption(s,a,false));assert.throws(()=>assertLegacyCompanyAdoption(s,b,true));assert.throws(()=>reserve(s,b,'LEGACY_DEVICE'));assert.throws(()=>assertLegacyCompanyAdoption(ready(s,a),a,true));assert.throws(()=>assertLegacyCompanyAdoption(reserve(emptyCompanyCatalog(),b),b,true));});
test('strict catalog shape, lifecycle revision, limits and no injected database or active company',()=>{const s=both();for(const x of [{...s,activeCompany:a},{...s,revision:1},{...s,companies:[s.companies[0],s.companies[0]]},{...s,companies:[{...s.companies[0],database:'other'}]},{...s,companies:[{...s.companies[0],label:'a\nb'}]},{...s,companies:[{...s.companies[0],state:'DELETED'}]},{...s,companies:Array(MAX_LOCAL_COMPANIES+1).fill(s.companies[0])}])assert.throws(()=>parseCompanyCatalog(x));assert.throws(()=>apply(s,{kind:'DELETE',id:a}));assert.throws(()=>apply(s,{kind:'RENAME',id:a,label:'Même entreprise'}));});
test('identity binding and strict V18 shape, unbound formats never auto-adopt',async()=>{assert.equal(assertCompanyBinding(a,a),a);assert.throws(()=>assertCompanyBinding(a,b));assert.throws(()=>assertCompanyBinding(a,undefined));await assert.rejects(parseCompanyBackup({version:17,core:{},custom:{}}));await assert.rejects(parseCompanyBackup({version:18,companyId:'company',core:{}}));await assert.rejects(parseCompanyBackup({version:18,companyId:a,core:{},extra:true}));await assert.rejects(parseCompanyBackup({version:18,companyId:a,core:{}},1));await assert.rejects(admitCompanyBackup({version:18,companyId:b,core:{}},a));await assert.rejects(bindLegacyCompanyBackup({version:17},emptyCompanyCatalog(),a,true));});

test('legacy adoption must precede other partitions and finish before another reservation',()=>{
 const pending=reserve(emptyCompanyCatalog(),a,'LEGACY_DEVICE');
 assert.throws(()=>reserve(pending,b));
 assert.throws(()=>reserve(ready(reserve(emptyCompanyCatalog(),b),b),a,'LEGACY_DEVICE'));
 assert.equal(reserve(ready(pending,a),b).companies.length,2);
});

test('company export filenames disambiguate identical commercial numbers without changing legacy names',()=>{
 const f='FACTEA-F2026-001.pdf';
 assert.equal(companyScopedFilename(companyDatabase(a),f),a+'-'+f);
 assert.notEqual(companyScopedFilename(companyDatabase(a),f),companyScopedFilename(companyDatabase(b),f));
 assert.equal(companyScopedFilename('facture-pwa-production-r9',f),f);
 assert.equal(companyScopedFilename(undefined,f),f);
 assert.throws(()=>companyScopedFilename('factea-docu-lab-os18-company-invalid',f));
});
