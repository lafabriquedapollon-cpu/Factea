// Synthetic L07 reference examples only. Never load real user records or imply actual tax rates.
import {composeModel} from './models.ts';
import {fromDecimal,mul,add,sub,div,quantize,rational,type Rational} from './exact.ts';
import {fail,record} from './inputs.ts';
import {calculateImport} from './fiscal.ts';
import {reviewProposal} from './assistant.ts';
import {parseScenarioCalendar,type ScenarioCalendar} from './calendar.ts';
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

export const importFields=[
 ['purchase','Achat du lot · USD','100'],['customsFx','Change douane · MAD/USD','10'],['paymentFx','Change paiement · MAD/USD','9.5'],['duty','Droit de douane manuel · %','30'],['vat','TVA import manuelle · %','20'],['recovery','Récupération TVA manuelle · %','50'],['bank','Frais bancaires · MAD','10'],['labor','Transformation · MAD','50'],['qtyIn','Quantité entrée · kg','10'],['qtyOut','Quantité vendable · kg','8']
] as const;
export const tenderFields=[
 ['qtyA','Quantité ligne A · unités','10'],['qtyB','Quantité ligne B · unités','5'],['priceB','Prix HT ligne B · MAD/unité','100'],['directA','Coût direct ligne A · MAD','600'],['directB','Coût direct ligne B · MAD','300'],['overhead','Charges indirectes · MAD','100'],['risk','Provision aléas · MAD','50'],['guarantee','Garantie immobilisée · MAD','200']
] as const;
export type TemplateValues=Record<string,string>;
export function templateFields(kind:DemoKind){if(kind==='IMPORT_DISTRIBUTION')return importFields;if(kind==='TENDER')return tenderFields;return fail('DEMO_KIND');}
export function templateValues(kind:DemoKind,blank=false):TemplateValues{return Object.fromEntries(templateFields(kind).map(([id,,value])=>[id,blank?'':value]));}
function numberText(raw:unknown){if(typeof raw!=='string')return fail('DEMO_INPUT');const s=raw.trim();if(!/^\d{1,12}(?:[.,]\d{1,6})?$/.test(s)||/^[1-9]\d{0,2}[.,]\d{3}$/.test(s))return fail('DEMO_INPUT');const [w,f='']=s.replace(',','.').split('.'),frac=f.replace(/0+$/,'');return BigInt(w).toString()+(frac?'.'+frac:'');}
function exactText(q:Rational){const n=quantize(q,6,'HALF_AWAY');if(q.n*1000000n!==n*q.d)return fail('DEMO_PRECISION');const w=n/1000000n,frac=(n%1000000n).toString().padStart(6,'0').replace(/0+$/,'');return w.toString()+(frac?'.'+frac:'');}
const cents=(q:Rational)=>quantize(q,2,'HALF_AWAY');
function exactCents(q:Rational){const n=cents(q);if(n*q.d!==q.n*100n)return fail('DEMO_MONEY_PRECISION');return n;}
export function proposalTemplate(text:unknown,proposal:unknown,review:unknown){
 const r=reviewProposal(text,proposal,review),kind=r.proposal.intent;
 if(kind!=='IMPORT_DISTRIBUTION'&&kind!=='TENDER')return fail('DEMO_KIND');
 const values=templateValues(kind,true);let price='';
 const mapped:string[]=[];
 const rules:Record<string,[string,string]>=kind==='IMPORT_DISTRIBUTION'?{purchase:['purchase','USD'],quantity:['qtyIn','kg'],sellable:['qtyOut','kg'],duty:['duty','%'],vat:['vat','%'],recovery:['recovery','%'],price:['price','MAD/kg']}:{indirect:['overhead','MAD'],risk:['risk','MAD'],guarantee:['guarantee','MAD']};
 for(const f of r.proposal.fields){const m=rules[f.id];if(!m||f.status!=='USER_STATED'||f.value===null||f.unit!==m[1])continue;if(m[0]==='price')price=f.value;else values[m[0]]=f.value;mapped.push(f.id);}
 // A single FX quote cannot specify two different FX rates. Tender aggregate quantities/costs cannot identify a line.
 // Estimates, unknowns, mismatched units and alternative prices stay blank, requiring explicit manual review.
 return {kind,values,price,mapped,unmapped:r.proposal.fields.filter(f=>f.value!==null&&!mapped.includes(f.id)).map(f=>f.id)};
}
export function demoScenario(kind:DemoKind,priceText:string,values:unknown=templateValues(kind)){
 const price=numberText(priceText),q=fromDecimal(price);if(q.n>1000000000n*q.d)return fail('DEMO_PRICE');
 const raw=record(values,templateFields(kind).map(([id])=>id)),val=(id:string)=>numberText(raw[id]),num=(id:string)=>fromDecimal(val(id));
 if(kind==='IMPORT_DISTRIBUTION'){
  const f=importFixture(),im=f.case.import;
  im.customsComponents[0].amount=val('purchase');im.customsComponents[0].customsFx.value=val('customsFx');im.customsComponents[0].paymentFx.value=val('paymentFx');
  const percent=(id:string)=>exactText(div(num(id),rational(100n)));
  im.charges[0].parameter.value=percent('duty');im.charges[1].parameter.value=val('bank');exactCents(num('bank'));im.vatRate.value=percent('vat');im.recovery.value=percent('recovery');
  const i=calculateImport(im),qtyIn=num('qtyIn'),qtyOut=num('qtyOut'),loss=sub(qtyIn,qtyOut);if(qtyIn.n<=0n||qtyOut.n<=0n||loss.n<0n)return fail('DEMO_QUANTITY');
  const labor=exactCents(num('labor')),revenue=cents(mul(q,qtyOut)),vat=BigInt(i.vatMinor),recoverable=BigInt(i.recoverableMinor);
  const variables:Record<string,string>={goodsCost:i.components[0].paid===0n?'0':decimalMinor(i.components[0].paid),dutyCost:decimalMinor(i.charges[0].minor),bankCost:decimalMinor(i.charges[1].minor),vatCost:decimalMinor(vat-recoverable),vatCredit:decimalMinor(recoverable),labor:decimalMinor(labor),qtyIn:val('qtyIn'),qtyOut:val('qtyOut'),loss:exactText(loss),revenue:decimalMinor(revenue),price};
  for(const v of f.draft.contract.inputs.variables)if(Object.hasOwn(variables,v.id))v.value.decimal=variables[v.id];
  const payments:Record<string,bigint>={gPay:i.components[0].paid,dPay:i.charges[0].minor,bPay:i.charges[1].minor,tPay:vat-recoverable,rPay:recoverable,lPay:labor,sale:revenue};
  for(const e of f.cash.events)e.minor=payments[e.id].toString();
  return f;
 }
 if(kind!=='TENDER')return fail('DEMO_KIND');
 const f=tenderFixture(),a=num('qtyA'),b=num('qtyB'),bPrice=num('priceB');if(a.n<=0n||b.n<=0n)return fail('DEMO_QUANTITY');
 f.case.lines[0].quantity=val('qtyA');f.case.lines[0].unitPriceHT=price;f.case.lines[1].quantity=val('qtyB');f.case.lines[1].unitPriceHT=val('priceB');
 const costs:Record<string,bigint>={directA:exactCents(num('directA')),directB:exactCents(num('directB')),overhead:exactCents(num('overhead')),risk:exactCents(num('risk'))};
 for(const v of f.draft.contract.inputs.variables)v.value.decimal=decimalMinor(costs[v.id]);
 const guarantee=exactCents(num('guarantee')),revenue=cents(mul(q,a))+cents(mul(bPrice,b));
 const payments:Record<string,bigint>={aPay:costs.directA,bPay:costs.directB,oPay:costs.overhead,rPay:costs.risk,lock:guarantee,release:guarantee,sale:revenue};
 for(const e of f.cash.events)e.minor=payments[e.id].toString();
 return f;
}

// Deliberately preserve demoScenario byte-for-byte for historical drafts.
export function scheduledScenario(kind:DemoKind,priceText:string,values:unknown,calendar:ScenarioCalendar|undefined,reviewedAt:string){
 const f=demoScenario(kind,priceText,values);
 if(calendar===undefined)return f;
 const {dates}=parseScenarioCalendar(kind,calendar,true);
 if('import' in f.case){
  const im=f.case.import;im.asOf=dates.asOf;im.paymentDate=dates.payment;
  // A manual rate is an assumption for the declared reference date, not a certified rate interval.
  for(const a of [...im.customsComponents.flatMap(c=>[c.customsFx,c.paymentFx]),...im.charges.map(c=>c.parameter),im.vatRate,im.recovery]){
   a.validFrom=dates.asOf;a.validThrough=dates.asOf;
  }
  for(const e of f.cash.events)e.date=e.id==='sale'?dates.sale:e.id==='lPay'?dates.labor:dates.payment;
 }else for(const e of f.cash.events)e.date=dates[e.id];
 const ordered=f.cash.events.map(e=>e.date).sort();f.cash.start=ordered[0];f.cash.end=ordered[ordered.length-1];
 f.review={...f.review,reviewedAt};
 return f;
}
