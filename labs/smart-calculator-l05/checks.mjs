import {evaluate,engineV1} from '../../src/domain/smartCalculator/engine.ts';
import {evaluateProduction} from '../../src/domain/smartCalculator/production.ts';
import {financialIndicators} from '../../src/domain/smartCalculator/indicators.ts';
import {sealReviewedSnapshot,exportValidated,replayValidated} from '../../src/domain/smartCalculator/snapshot.ts';
export const mad={kind:'money',currency:'MAD'},kg={kind:'measure',dimension:'mass',symbol:'kg'},count={kind:'measure',dimension:'count',symbol:'item'},one={kind:'measure',dimension:'ratio',symbol:'one'},rate={kind:'rate',numerator:mad,denominator:count};
export const v=(id,unit,decimal,state='confirmed')=>({id,unit,value:{state,decimal,provenance:{sourceId:id,detail:'Synthetic fixture'}}});
export const fixture=()=>({version:1,inputs:{version:1,variables:[v('rawCost',mad,'100'),v('addedCost',mad,'20'),v('fixedCost',mad,'40'),v('qtyIn',kg,'10'),v('qtyA',kg,'8'),v('lossA',kg,'2'),v('qtyB',kg,'6'),v('qtyC',kg,'1'),v('lossB',kg,'1'),v('sold',count,'10'),v('revenue',mad,'250'),v('listPrice',rate,'30'),v('discount',one,'0.1'),v('target',one,'0.2')],conversions:[]},formulas:[],metrics:['revenue'],ledger:{sources:[{id:'raw',variableId:'rawCost',evidenceId:'rawInvoice',role:'ECONOMIC'},{id:'extra',variableId:'addedCost',evidenceId:'extraInvoice',role:'ECONOMIC'},{id:'fixed',variableId:'fixedCost',evidenceId:'fixedInvoice',role:'ECONOMIC'}],operations:[{id:'stage1',op:'TRANSFER',input:'raw',output:'mid'},{id:'addFees',op:'MERGE',inputs:['mid','extra'],output:'stage2Input'},{id:'stage2',op:'SPLIT',input:'stage2Input',outputs:[{tokenId:'finished',weightRef:'qtyB'},{tokenId:'coproduct',weightRef:'qtyC'},{tokenId:'waste',weightRef:'lossB'}]}],terminals:[{tokenId:'finished',bucketId:'variable'},{tokenId:'coproduct',bucketId:'variable'},{tokenId:'waste',bucketId:'variable'},{tokenId:'fixed',bucketId:'fixedBucket'}],rounding:[{currency:'MAD',scale:2,mode:'HALF_AWAY'}]}});
export const plan=()=>({version:1,stages:[{id:'first',operationId:'stage1',inputQuantityRef:'qtyIn',lossQuantityRef:'lossA',costPolicy:'ABSORB',valuation:'QUANTITY',outputs:[{tokenId:'mid',quantityRef:'qtyA',kind:'PRODUCT'}]},{id:'second',operationId:'stage2',inputQuantityRef:'qtyA',lossQuantityRef:'lossB',costPolicy:'ALLOCATE',valuation:'QUANTITY',outputs:[{tokenId:'finished',quantityRef:'qtyB',kind:'PRODUCT'},{tokenId:'coproduct',quantityRef:'qtyC',kind:'PRODUCT'},{tokenId:'waste',quantityRef:'lossB',kind:'LOSS'}]}]});
export const spec=()=>({version:1,currency:'MAD',quantityRef:'sold',netRevenueRef:'revenue',listPriceRef:'listPrice',discountRef:'discount',targetMarginRef:'target',fixedBuckets:['fixedBucket'],variableBuckets:['variable']});
export function check(condition,label){if(!condition)throw Error(label);}
export function same(a,b,label){check(JSON.stringify(a,(_,x)=>typeof x==='bigint'?x.toString():x)===JSON.stringify(b,(_,x)=>typeof x==='bigint'?x.toString():x),label);}
const rat=(n,d=1)=>({n:String(n),d:String(d)});
export function referenceChecks(){
 const f=fixture(),p=evaluateProduction(f,plan()),i=financialIndicators(f,spec());
 same(p.stages.map(x=>x.yield),[rat(4,5),rat(7,8)],'yield');
 same(p.evaluation.ledger.postings.find(x=>x.tokenId==='finished').origins,[{sourceId:'extra',minor:'1500'},{sourceId:'raw',minor:'7500'}],'finished allocation');
 same(i.totalCost,rat(160),'total');same(i.profit,rat(90),'profit');same(i.margin,rat(9,25),'margin');same(i.markup,rat(9,16),'markup');
 same(i.unitCost,rat(16),'unit cost');same(i.targetUnitPrice,rat(20),'target price');same(i.discountedUnitPrice,rat(27),'discount');
 same(i.breakEvenQuantity,rat(8,3),'break-even');same(i.breakEvenWholeQuantity,rat(3),'whole');
 same(i.maxDiscountForTarget,rat(1,3),'max discount');
 const draft={schema:1,kind:'draft',simulationId:'sim',revision:1,contract:f},review={reviewId:'r',reviewedAt:'2026-12-06T14:00:00.000Z',acknowledgedEstimates:[]};
 const s=sealReviewedSnapshot(draft,review,engineV1),wire=exportValidated(s,engineV1);same(replayValidated(wire,engineV1),s,'real replay');
 return {stageCount:p.stages.length,total:i.totalCost.n.toString(),wire};
}
export function oracleChecks(rows){
 for(const x of rows){const f=fixture(),set=(id,n)=>{f.inputs.variables.find(v=>v.id===id).value.decimal=String(n);};set('rawCost',x.raw);set('addedCost',x.extra);set('fixedCost',x.fixed);set('sold',x.qty);set('revenue',x.revenue);set('listPrice',x.price);
  const p=evaluateProduction(f,plan()),i=financialIndicators(f,spec());
  for(const [id,expected] of Object.entries(x.postings)){const actual=p.evaluation.ledger.postings.find(t=>t.tokenId===id).origins;same(actual,expected,'oracle postings '+id);}
  for(const [id,expected] of Object.entries(x.indicators))same(i[id],expected,'oracle '+id);
 }
 return rows.length;
}
