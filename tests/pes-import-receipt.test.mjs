import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyStock,stockBalances,STOCK_MAX_QUANTITY} from '../src/domain/stock.ts';
import {emptyBusinessProfile,applyBusinessCommand} from '../src/domain/businessProfile.ts';
import {emptyStockValueRegister,receiptTotals,proposeStockValue} from '../src/domain/stockValueCommands.ts';
import {proposeImportReceipt,reviewImport} from '../src/domain/importReceipt.ts';

const today='2026-12-17',stamp=today+'T10:00:00.000Z';
const catalog=['a','b'].map(id=>({id,designation:'Fictif '+id,unit:'Pièce',lastUnitPriceHT:0,vatRate:20,usageCount:0,createdAt:stamp,updatedAt:stamp}));
const initial=emptyStock(),reg=emptyStockValueRegister();
let profile=applyBusinessCommand(emptyBusinessProfile(),0,{kind:'CONFIGURE',activity:'TRADE',activityDetail:'',stockEnabled:true},initial,catalog);
for(const articleId of ['a','b'])profile=applyBusinessCommand(profile,profile.revision,{kind:'CLASSIFY',articleId,itemType:'PRODUCT_TRACKED'},initial,catalog);
const command={kind:'IMPORT_RECEIPT',reference:'r-001',fees:'2100',lines:[{id:'a',quantity:'100',unitPrice:'80'},{id:'b',quantity:'50',unitPrice:'120'}]};
const apply=(c=command,stock=initial,register=reg)=>proposeImportReceipt(profile,stock,register,c,catalog,today);

test('review and receipt keep exact acquisition components and quantities',()=>{
 const review=reviewImport(command);assert.equal(review.costs.totalMinor,'1610000');
 assert.deepEqual(review.costs.items.map(x=>[x.feesMinor,x.unitMinor]),[['120000','9200'],['90000','13800']]);
 const after=apply();
 assert.deepEqual(stockBalances(after.stock).map(b=>b.quantityMilli),[100000,50000]);
 assert.deepEqual(after.register.records.map(r=>r.proof.goods.reference),['R-001','R-001']);
 assert.deepEqual(after.register.records.map(r=>receiptTotals(r.proof).totalCents),[920000,690000]);
 assert.equal(initial.revision,0);assert.equal(reg.revision,0);
});

test('duplicate reference including case and whitespace cannot write a second receipt',()=>{
 const after=apply();
 assert.throws(()=>apply({...command,reference:' R-001 '},after.stock,after.register),/déjà été réceptionnée/);
 assert.equal(after.stock.revision,2);assert.equal(after.register.revision,2);
});

test('second tracked line exceeding stock limit fails without mutating either journal',()=>{
 const opening=proposeStockValue(profile,initial,reg,{profileRevision:profile.revision,stockRevision:0,valueRevision:0},{
  kind:'MOVE',movement:{id:'b-init',kind:'OPENING',articleId:'b',date:today,quantityMilli:STOCK_MAX_QUANTITY-50000,reason:'Fixture PES'},
  cost:{kind:'KNOWN',goods:{id:'b-init-cost',reference:'Fixture',amountCents:0,certainty:'CONFIRMED'},direct:[],reason:'Fixture'},
 },catalog,today);
 const saved=structuredClone(opening);
 assert.throws(()=>apply({...command,lines:[command.lines[0],{...command.lines[1],quantity:'51'}]},opening.stock,opening.register),/Stock négatif ou hors limite/);
 assert.deepEqual(opening,saved);
 const accepted=apply(command,opening.stock,opening.register);
 assert.equal(stockBalances(accepted.stock).find(x=>x.articleId==='b').quantityMilli,STOCK_MAX_QUANTITY);
});

test('invalid and mismatched basket inputs are rejected',()=>{
 assert.throws(()=>apply({...command,reference:'x:y'}),/Référence achat/);
 assert.throws(()=>apply({...command,lines:[command.lines[0],command.lines[0]]}),/articles distincts/);
 assert.throws(()=>apply({...command,lines:[command.lines[0],{...command.lines[1],id:'c'}]}),/produit explicitement suivi/);
});
