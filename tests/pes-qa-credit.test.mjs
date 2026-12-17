import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newDocument} from '../src/domain/documents.ts';
import {emptyBusinessState,parseBusinessState,restoredBusinessState} from '../src/data/businessState.ts';
import {applyBusinessCommand} from '../src/domain/businessProfile.ts';
import {proposeDelivery} from '../src/domain/stockDelivery.ts';
import {emptyStockValueRegister,proposeStockValue} from '../src/domain/stockValueCommands.ts';
import {proposeQaCreditReturn} from '../src/domain/qaCreditReturn.ts';

function setup(full){
 const today='2026-12-14',date=new Date(today+'T12:00:00Z'),s=emptyBusinessState(),articleId='article',catalog=[{id:articleId,designation:'Fictif',unit:'Pièce'}];
 const configured=applyBusinessCommand(s.profile,0,{kind:'CONFIGURE',activity:'TRADE',activityDetail:'',stockEnabled:true},s.stock,catalog);
 const profile=applyBusinessCommand(configured,configured.revision,{kind:'CLASSIFY',articleId,itemType:'PRODUCT_TRACKED'},s.stock,catalog);
 const make=(type,id,number,source='')=>({...newDocument(type,20,source,date,()=>id+'-line'),id,number,client:'Client fictif',status:'FINALIZED',lines:[{id:id+'-line',designation:'Fictif',unit:'Pièce',quantity:20,unitPriceHT:150,vatRate:20,discountPercent:0}]});
 const bl=make('BL','pes-r69-bl','BL-2026-0100'),invoice=make('FACTURE','pes-r69-invoice','F-2026-0100',bl.id);
 invoice.payments=[{id:'payment',amount:full?3600:1200,date:today}];if(full){invoice.status='PAID';invoice.paidAt=date.toISOString();}
 const documents=[bl,invoice],opening=proposeStockValue(profile,s.stock,emptyStockValueRegister(),{profileRevision:profile.revision,stockRevision:0,valueRevision:0},{kind:'MOVE',movement:{kind:'OPENING',id:'opening',articleId,date:today,quantityMilli:100000,reason:'Fictif'},cost:{kind:'KNOWN',reason:'Fictif',goods:{id:'cost',reference:'Fictif',amountCents:920000,certainty:'CONFIRMED'},direct:[]}},catalog,today);
 const issued=proposeDelivery(profile,opening.stock,opening.register,{profileRevision:profile.revision,stockRevision:1,valueRevision:1},{kind:'DELIVERY',documentId:bl.id,lineId:bl.lines[0].id,movement:{kind:'OUT',id:'out',articleId,date:today,quantityMilli:20000,reason:'Fictif'}},catalog,documents,today);
 return {w:{invoice,documents,profile,catalog,stock:issued.stock,register:issued.register,existing:[]},today};
}
for(const full of [false,true])test('avoir QA '+(full?'total':'partiel')+' : coûts historiques, paiements immuables et rejeu refusé',()=>{
 const {w,today}=setup(full),prior=structuredClone(w);
 const a=proposeQaCreditReturn(w,full?'20':'2',today);
 assert.deepEqual([a.credit.htCents,a.credit.vatCents,a.credit.ttcCents,a.credit.receivableCents,a.credit.clientCreditCents,a.credit.returnedCostCents,a.credit.refundCents],full?[300000,60000,360000,0,360000,184000,0]:[30000,6000,36000,204000,0,18400,0]);
 assert.deepEqual(a.valuation.items.map(x=>[x.quantityMilli,x.valueCents]),full?[[100000,920000]]:[[82000,754400]]);
 assert.deepEqual(w,prior);
 assert.throws(()=>proposeQaCreditReturn({...w,existing:[a.credit],stock:a.stock,register:a.register},full?'20':'2',today),/doublon/);
});
test('aucun avoir QA sur retour excédentaire, origine ambiguë ou facture non fictive',()=>{
 const {w,today}=setup(false);
 assert.throws(()=>proposeQaCreditReturn(w,'21',today),/supérieure/);
 assert.throws(()=>proposeQaCreditReturn({...w,documents:[...w.documents,{...w.invoice,id:'un-autre'}]},'2',today),/ambiguë/);
 assert.throws(()=>proposeQaCreditReturn({...w,invoice:{...w.invoice,id:'production'}},'2',today),/fictive/);
});

test('registre QA intégré : état décodé, falsification et restauration refusées',()=>{
 const {w,today}=setup(false),a=proposeQaCreditReturn(w,'2',today);
 const state={version:1,profile:w.profile,stock:a.stock,valuation:{version:1,baseStockRevision:0,register:a.register},qaCredits:[a.credit]};
 assert.deepEqual(parseBusinessState(state,w.catalog).qaCredits,[a.credit]);
 assert.throws(()=>parseBusinessState({...state,qaCredits:[{...a.credit,returnedCostCents:0}]},w.catalog),/retour valorisé/);
 assert.throws(()=>parseBusinessState({...state,qaCredits:[a.credit,a.credit]},w.catalog),/incohérent/);
 assert.throws(()=>restoredBusinessState(undefined,state,w.catalog),/restauration interdite/);
});
