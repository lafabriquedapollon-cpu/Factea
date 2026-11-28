import test from 'node:test';import assert from 'node:assert/strict';import {assistantAlerts,suggestFrequent} from '../src/domain/assistantAlerts.ts';import {newDocument} from '../src/domain/documents.ts';
const today='2026-11-28';
const c=(id,n=1,date='2026-11-01')=>({id,name:'Atlas',company:'',usageCount:n,updatedAt:date});
const a=(id,n=1,date='2026-11-01')=>({id,designation:'Gants',unit:'Boîte',lastUnitPriceHT:20,vatRate:20,usageCount:n,updatedAt:date});
const doc=(over={})=>({...newDocument('FACTURE',20),id:'f',number:'F-2026-001',date:'2026-11-01',dueDate:'2026-11-20',status:'FINALIZED',client:'Atlas',lines:[{id:'l',designation:'Gants',unit:'Boîte',quantity:1,unitPriceHT:200,vatRate:20,discountPercent:0}],payments:[],...over});
const alerts=(d=[],e=[],cl=[],ca=[])=>assistantAlerts(d,e,cl,ca,today);
test('frequency then recency then stable ID',()=>{const r=suggestFrequent([c('b',2),c('a',2),c('c',1)],[a('x',2,'2026-11-02')],today);assert.deepEqual(r.items.map(x=>x.id),['x','a','b','c']);assert(r.items.every(x=>x.basis))});
test('zero usage and future dates excluded',()=>assert.equal(suggestFrequent([c('a',0),c('b',3,'2026-12-01')],[],today).total,0));
test('duplicate ID or invalid count fails closed',()=>{assert.equal(suggestFrequent([c('a'),c('a')],[],today).ok,false);assert.equal(suggestFrequent([c('a',-1)],[],today).ok,false)});
test('late and undated only with amount due',()=>{assert(alerts([doc()]).items.some(x=>x.code==='OVERDUE'));assert(alerts([doc({dueDate:''})]).items.some(x=>x.code==='UNDATED'));assert(!alerts([doc({dueDate:today})]).items.some(x=>x.code==='OVERDUE'))});
test('homonyms remain separate',()=>assert.equal(alerts([],[],[c('a'),c('b')]).items.filter(x=>x.code==='POSSIBLE_HOMONYM').length,2));
test('price variation draft only and unique match',()=>{let d=doc({status:'DRAFT',number:''});d.lines[0].unitPriceHT=25;assert(alerts([d],[],[],[a('x')]).items.some(x=>x.code==='PRICE_VARIATION'));assert(!alerts([d],[],[],[a('x'),a('y')]).items.some(x=>x.code==='PRICE_VARIATION'));assert(!alerts([doc()],[],[],[a('x')]).items.some(x=>x.code==='PRICE_VARIATION'))});
test('invalid invoice is visible and financial alert blocks',()=>{const r=alerts([doc({payments:[{id:'p',amount:300,date:'2026-11-10'}]})]);assert(r.items.some(x=>x.code==='INVALID_INVOICE'));assert(r.items.some(x=>x.code==='FINANCE_BLOCKED'))});
test('limits and deterministic order',()=>{let rows=Array.from({length:40},(_,i)=>c(String(i)));const r=alerts([],[],rows);assert.equal(r.total,40);assert.equal(r.items.length,20);assert(r.truncated);assert.deepEqual(r,alerts([],[],[...rows].reverse()))});
test('pure nonmutation',()=>{const d=[doc()],cl=[c('a')],ca=[a('x')],before=JSON.stringify([d,cl,ca]);alerts(d,[],cl,ca);suggestFrequent(cl,ca,today);assert.equal(JSON.stringify([d,cl,ca]),before)});

test('price comparison skips different units',()=>{let d=doc({status:'DRAFT',number:''});d.lines[0].unitPriceHT=25;d.lines[0].unit='Carton';assert(!alerts([d],[],[],[a('x')]).items.some(x=>x.code==='PRICE_VARIATION'))});
