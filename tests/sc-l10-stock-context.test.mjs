import test from 'node:test';import assert from 'node:assert/strict';
import {emptySimulationRegistry,mutateSimulationRegistry} from '../src/domain/smartCalculator/registry.ts';
import {templateValues} from '../src/domain/smartCalculator/demoExamples.ts';
import {emptyStock,applyStockCommand} from '../src/domain/stock.ts';
import {emptyStockValueRegister,proposeStockValue} from '../src/domain/stockValueCommands.ts';
import {emptyBusinessProfile,applyBusinessCommand} from '../src/domain/businessProfile.ts';
import {planStockContext,confirmStockContext} from '../src/data/simulationStockContext.ts';
const today='2026-12-08',at=today+'T09:00:00.000Z',item={id:'item',designation:'Lot',unit:'kg',lastUnitPriceHT:250,vatRate:20,usageCount:0,createdAt:at,updatedAt:at};
const request={articleId:item.id,sourceLine:'LOT'};
function registry(kind='IMPORT_DISTRIBUTION'){
 let r=mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim1',draft:{title:'SC',kind,values:templateValues(kind),price:kind==='TENDER'?'100':'250',favorable:kind==='TENDER'?'110':'275',adverse:kind==='TENDER'?'90':'225',sourceText:''}});
 return mutateSimulationRegistry(r,1,{kind:'VALIDATE',id:'sim1',expectedRevision:1,reviewedAt:at,acknowledged:true});
}
const configured=()=>{
 const catalog=[item],stock=emptyStock(),profile=applyBusinessCommand(emptyBusinessProfile(),0,{kind:'CONFIGURE',activity:'TRADE',activityDetail:'',stockEnabled:true},stock,catalog);
 const tracked=applyBusinessCommand(profile,profile.revision,{kind:'CLASSIFY',articleId:item.id,itemType:'PRODUCT_TRACKED'},stock,catalog);
 return {state:{version:1,profile:tracked,stock},catalog,documents:[]};
};
test('L10B R21 no history is not recorded zero, simulated quantity is not availability',()=>{
 const r=registry(),w=configured(),p=planStockContext(r,'sim1',1,request,w);
 assert.deepEqual(p.planned,{quantity:'8',unit:'kg',economicCostMinor:'144000',certainty:'ESTIMATED'});
 assert.equal(p.actual.quantityMilli,null);assert.equal(p.actual.valuationStatus,'NO_HISTORY');assert.equal(p.execution,'DISABLED');
 const stock=applyStockCommand(w.state.stock,0,{kind:'OPENING',id:'open',articleId:item.id,date:today,quantityMilli:0,reason:'Synthetic opening'},w.catalog,today);
 const next=planStockContext(r,'sim1',1,request,{...w,state:{...w.state,stock}});
 assert.equal(next.actual.quantityMilli,0);assert.equal(next.actual.valuationStatus,'NOT_ACTIVATED');assert.equal(next.actual.valueCents,null);
 assert.throws(()=>confirmStockContext(r,'sim1',1,request,p,true,{...w,state:{...w.state,stock}}),/SC_TRANSFER_STALE/);
});
test('L10B R21 recorded quantity and confirmed valuation stay distinct from planned economic cost',()=>{
 const r=registry(),w=configured(),s=w.state,register=emptyStockValueRegister();
 const proposal=proposeStockValue(s.profile,s.stock,register,{profileRevision:s.profile.revision,stockRevision:0,valueRevision:0},{kind:'MOVE',movement:{kind:'OPENING',id:'open',articleId:item.id,date:today,quantityMilli:5000,reason:'Synthetic inventory'},cost:{kind:'KNOWN',goods:{id:'goods',reference:'Synthetic invoice',amountCents:60000,certainty:'CONFIRMED'},direct:[],reason:'Synthetic proof'}},w.catalog,today);
 const next={...w,state:{...s,stock:proposal.stock,valuation:{version:1,baseStockRevision:0,register:proposal.register}}};
 const before=JSON.stringify(next),p=planStockContext(r,'sim1',1,request,next);
 assert.equal(p.actual.quantityMilli,5000);assert.equal(p.actual.valueCents,60000);assert.equal(p.actual.valuationStatus,'CONFIRMED');assert.equal(p.planned.economicCostMinor,'144000');
 assert.deepEqual(confirmStockContext(r,'sim1',1,request,p,true,next),p);assert.equal(JSON.stringify(next),before);
 assert.throws(()=>confirmStockContext(r,'sim1',1,request,{...p,actual:{...p.actual,valueCents:144000}},true,next),/SC_TRANSFER_STALE/);
 assert.throws(()=>confirmStockContext(r,'sim1',1,request,p,false,next),/SC_TRANSFER_REVIEW/);
});
test('L10B R21 unknown valuation stays unknown; wrong unit, untracked and DQE abstain',()=>{
 const r=registry(),w=configured(),s=w.state,register=emptyStockValueRegister();
 const proposal=proposeStockValue(s.profile,s.stock,register,{profileRevision:s.profile.revision,stockRevision:0,valueRevision:0},{kind:'MOVE',movement:{kind:'OPENING',id:'open',articleId:item.id,date:today,quantityMilli:5000,reason:'Synthetic inventory'},cost:{kind:'UNKNOWN',reason:'No proof'}},w.catalog,today);
 const next={...w,state:{...s,stock:proposal.stock,valuation:{version:1,baseStockRevision:0,register:proposal.register}}};
 const p=planStockContext(r,'sim1',1,request,next);assert.equal(p.actual.quantityMilli,5000);assert.equal(p.actual.valueCents,null);assert.equal(p.actual.valuationStatus,'UNKNOWN');
 assert.throws(()=>planStockContext(r,'sim1',1,request,{...w,catalog:[{...item,unit:'Pièce'}]}),/SC_TRANSFER_STOCK_MAPPING/);
 assert.throws(()=>planStockContext(r,'sim1',1,request,{...w,state:{...s,profile:emptyBusinessProfile()}}),/SC_TRANSFER_STOCK_DISABLED/);
 assert.throws(()=>planStockContext(registry('TENDER'),'sim1',1,request,w),/SC_TRANSFER_STOCK_SCOPE/);
});
