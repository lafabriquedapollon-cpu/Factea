// Synthetic L07 reference examples only. Never load real user records or imply actual tax rates.
import {composeModel} from './models.ts';
import {fromDecimal,mul,add,quantize,rational} from './exact.ts';
import {fail} from './inputs.ts';
const mad={kind:'money',currency:'MAD'},kg={kind:'measure',dimension:'mass',symbol:'kg'},item={kind:'measure',dimension:'count',symbol:'item'},one={kind:'measure',dimension:'ratio',symbol:'one'},rate={kind:'rate',numerator:mad,denominator:kg},p={currency:'MAD',scale:2,mode:'HALF_AWAY'};
const v=(id:string,unit:object,decimal:string)=>({id,unit,value:{state:'confirmed',decimal,provenance:{sourceId:id,detail:'Explicit hypothetical input'}}});
const source=(id:string,variableId:string,evidenceId:string,role='ECONOMIC')=>({id,variableId,evidenceId,role});
const a=(id:string,value:string)=>({kind:'MANUAL',id,value,validFrom:'2026-01-01',validThrough:'2026-12-31',evidence:'Hypothetical assumption',reviewId:'r'});
const ev=(id:string,date:string,kind:string,minor:number,obligationId:string)=>({id,date,kind,minor:String(minor),obligationId,evidence:'Hypothetical scheduled payment',certainty:'ASSUMED'});
const cash=(events:ReturnType<typeof ev>[])=>({version:1,currency:'MAD',scale:2,start:'2026-12-01',end:'2026-12-31',openingMinor:'0',events});
const review={reviewId:'r',reviewedAt:'2026-12-06T14:00:00.000Z',acknowledgedEstimates:[]};
const draft=(id:string,variables:ReturnType<typeof v>[],sources:ReturnType<typeof source>[],operations:object[],terminals:object[])=>({schema:1,kind:'draft',simulationId:id,revision:1,contract:{version:1,inputs:{version:1,variables,conversions:[]},formulas:[],metrics:[],ledger:{sources,operations,terminals,rounding:[p]}}});
export function importFixture(){
 const variables=[v('goodsCost',mad,'950'),v('dutyCost',mad,'300'),v('bankCost',mad,'10'),v('vatCost',mad,'130'),v('vatCredit',mad,'130'),v('labor',mad,'50'),v('qtyIn',kg,'10'),v('qtyOut',kg,'8'),v('loss',kg,'2'),v('revenue',mad,'2000'),v('price',rate,'250'),v('discount',one,'0'),v('target',one,'0.2')];
 const sources=[source('g','goodsCost','goods'),source('d','dutyCost','duty'),source('b','bankCost','bank'),source('t','vatCost','vatEconomic'),source('rTax','vatCredit','vatRecoverable','RECOVERABLE'),source('l','labor','laborDoc')];
 const operations=[{id:'merge',op:'MERGE',inputs:['g','d','b','t','l'],output:'batch'},{id:'process',op:'TRANSFER',input:'batch',output:'finished'}];
 return {schema:1,model:composeModel('importDistribution','Import transformation distribution',['IMPORT','TRANSFORM','DISTRIBUTE','CASH']),draft:draft('importSim',variables,sources,operations,[{tokenId:'finished',bucketId:'variable'},{tokenId:'rTax',bucketId:'recoverable'}]),review,
 cash:cash([ev('gPay','2026-12-10','SUPPLIER',95000,'goods'),ev('dPay','2026-12-10','TAX_PAYMENT',30000,'duty'),ev('bPay','2026-12-10','BANK_FEE',1000,'bank'),ev('tPay','2026-12-10','TAX_PAYMENT',13000,'vatEconomic'),ev('rPay','2026-12-10','TAX_PAYMENT',13000,'vatRecoverable'),ev('lPay','2026-12-11','SUPPLIER',5000,'laborDoc'),ev('sale','2026-12-20','SALE',200000,'customer')]),
 case:{kind:'IMPORT_DISTRIBUTION',import:{version:1,asOf:'2026-12-06',policy:p,origin:'Hypothetical',regime:'Hypothetical',hsCode:'123456',valuationEvidence:'Synthetic',customsComponents:[{evidenceId:'goods',currency:'USD',amount:'100',customsFx:a('cf','10'),paymentFx:a('pf','9.5')}],charges:[{evidenceId:'duty',kind:'DUTY',basis:'VALUE',parameter:a('dutyRate','0.3'),includedInVatBase:true},{evidenceId:'bank',kind:'BANK',basis:'FIXED',parameter:a('bankFee','10'),includedInVatBase:false}],vatRate:a('vat','0.2'),recovery:a('recovery','0.5'),paymentDate:'2026-12-10'},production:{version:1,stages:[{id:'stage',operationId:'process',inputQuantityRef:'qtyIn',lossQuantityRef:'loss',costPolicy:'ABSORB',valuation:'QUANTITY',outputs:[{tokenId:'finished',quantityRef:'qtyOut',kind:'PRODUCT'}]}]},indicators:{version:1,currency:'MAD',quantityRef:'qtyOut',netRevenueRef:'revenue',listPriceRef:'price',discountRef:'discount',targetMarginRef:'target',fixedBuckets:[],variableBuckets:['variable']},taxEconomicEvidenceId:'vatEconomic',taxRecoverableEvidenceId:'vatRecoverable',acknowledgedAssumptions:['cf','pf','dutyRate','bankFee','vat','recovery'],revenueTaxScope:'NET_REVENUE_ONLY'}};
}
export function tenderFixture(){
 const variables=[v('directA',mad,'600'),v('directB',mad,'300'),v('overhead',mad,'100'),v('risk',mad,'50')],sources=[source('a','directA','costA'),source('b','directB','costB'),source('o','overhead','overheadDoc'),source('r','risk','riskDoc')];
 return {schema:1,model:composeModel('tenderMorocco','BPU DQE',['TENDER','CASH']),draft:draft('tenderSim',variables,sources,[],[{tokenId:'a',bucketId:'lineA'},{tokenId:'b',bucketId:'lineB'},{tokenId:'o',bucketId:'indirect'},{tokenId:'r',bucketId:'risk'}]),review,
 cash:cash([ev('lock','2026-12-02','GUARANTEE_LOCK',20000,'guarantee'),ev('aPay','2026-12-03','SUPPLIER',60000,'costA'),ev('bPay','2026-12-04','SUPPLIER',30000,'costB'),ev('oPay','2026-12-05','SUPPLIER',10000,'overheadDoc'),ev('rPay','2026-12-06','SUPPLIER',5000,'riskDoc'),ev('sale','2026-12-20','SALE',150000,'customer'),ev('release','2026-12-22','GUARANTEE_RELEASE',20000,'guarantee')]),
 case:{kind:'TENDER',lines:[{id:'A',description:'Synthetic work A',unit:item,quantity:'10',unitPriceHT:'100',directBucket:'lineA'},{id:'B',description:'Synthetic work B',unit:item,quantity:'5',unitPriceHT:'100',directBucket:'lineB'}],indirectBuckets:['indirect'],contingencyBuckets:['risk'],taxScope:'HT_ONLY',guaranteeObligationIds:['guarantee']}};
}

export type DemoKind='IMPORT_DISTRIBUTION'|'TENDER';
export function decimalMinor(n:bigint){const abs=n<0n?-n:n,whole=abs/100n,frac=(abs%100n).toString().padStart(2,'0').replace(/0+$/,'');return (n<0n?'-':'')+whole.toString()+(frac?'.'+frac:'');}
export function demoScenario(kind:DemoKind,priceText:string){
 const price=priceText.trim().replace(',','.'),q=fromDecimal(price);
 if(q.n<0n||q.n>1000000000n*q.d)return fail('DEMO_PRICE');
 if(kind==='IMPORT_DISTRIBUTION'){
  const f=importFixture(),revenue=quantize(mul(q,rational(8n)),2,'HALF_AWAY');
  const priceVar=f.draft.contract.inputs.variables.find(v=>v.id==='price')!,rev=f.draft.contract.inputs.variables.find(v=>v.id==='revenue')!;
  priceVar.value.decimal=price;rev.value.decimal=decimalMinor(revenue);f.cash.events.find(e=>e.id==='sale')!.minor=revenue.toString();return f;
 }
 if(kind!=='TENDER')return fail('DEMO_KIND');
 const f=tenderFixture();f.case.lines[0].unitPriceHT=price;
 const revenue=quantize(add(mul(q,rational(10n)),rational(500n)),2,'HALF_AWAY');
 f.cash.events.find(e=>e.id==='sale')!.minor=revenue.toString();return f;
}
