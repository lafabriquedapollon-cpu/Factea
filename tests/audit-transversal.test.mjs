import test from 'node:test';import assert from 'node:assert/strict';
import {defaultCompany,newDocument,validateDocument,applyPayment} from '../src/domain/documents.ts';
import {parseBackup} from '../src/data/backup.ts';
import {dashboardSummary,invoiceBalance} from '../src/domain/dashboard.ts';
import {treasurySummary} from '../src/domain/treasury.ts';
import {accountingPack} from '../src/domain/accountingPack.ts';
const today='2026-12-01',from='2026-12-01';
function d(id){return {...newDocument('FACTURE',20),id,date:today,number:'F-2026-'+id,status:'FINALIZED',client:'Atlas',object:'Service',lines:[{id:id+'-line',designation:'Service',unit:'Pièce',quantity:1,unitPriceHT:100,vatRate:20,discountPercent:0}]}}
const p=(id,amount,date=today)=>({id,amount,date,method:'CASH',note:'',createdAt:today+'T12:00:00Z'});
const backup=documents=>parseBackup({version:3,company:defaultCompany(2026),documents,clients:[],catalog:[],counters:[]});
test('AUDIT FINDING F1: backup accepts PAID without payments, downstream rejects',()=>{const x=backup([{...d('a'),status:'PAID'}]).documents[0];assert.equal(invoiceBalance(x),null);assert.equal(treasurySummary([x],today).finance,null);assert.equal(accountingPack([x],[],today,from,today).ok,false)});
test('AUDIT FINDING F2: backup accepts duplicate payment IDs across invoices, treasury/export reject',()=>{const x=backup([{...d('a'),payments:[p('same',10)]},{...d('b'),payments:[p('same',10)]}]).documents;assert.equal(dashboardSummary(x,'ALL').finance.collected,20);assert.equal(treasurySummary(x,today).finance,null);assert.equal(accountingPack(x,[],today,from,today).ok,false)});
test('AUDIT FINDING F3: finite but unsafe cent value accepted at final validation and backup',()=>{const x=d('a');x.lines[0].unitPriceHT=Number.MAX_SAFE_INTEGER;assert.deepEqual(validateDocument(x),[]);assert.equal(backup([x]).documents.length,1);assert.equal(invoiceBalance(x),null)});
test('AUDIT FINDING F4: future-dated payment accepted; dashboard counts it and treasury excludes it',()=>{const x=applyPayment(d('a'),{amount:120,date:'2026-12-02',method:'CASH'},new Date(today+'T12:00:00Z'));assert.equal(x.status,'PAID');assert.equal(dashboardSummary([x],'ALL').finance.collected,120);const t=treasurySummary([x],today);assert.equal(t.finance.receivedCents,0);assert.equal(t.finance.remainingCents,12000);assert.equal(t.futurePayments.length,1)});
test('AUDIT KNOWN LIMIT F5: cancelled paid invoice cash excluded but explicitly isolated in R23',()=>{const paid=applyPayment(d('a'),{amount:120,date:today,method:'CASH'});const x={...paid,status:'CANCELLED',cancelledAt:today+'T12:00:00Z'};const t=treasurySummary([x],today),r=accountingPack([x],[],today,from,today);assert.equal(t.finance.receivedCents,0);assert.equal(r.ok,true);assert.equal(r.pack.totals.receiptsCents,0);assert.equal(r.pack.issues.find(i=>i.kind==='CANCELLED_WITH_PAYMENT').amountCents,12000)});
