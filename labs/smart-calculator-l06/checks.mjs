import {calculateVat,calculateImport} from '../../src/domain/smartCalculator/fiscal.ts';
const decimal=n=>{const s=(n/100).toFixed(2).replace(/0+$/,'').replace(/\.$/,'');return s||'0'};
export function run(rows){
 const a=(id,value)=>({kind:'MANUAL',id,value,validFrom:'2026-01-01',validThrough:'2026-12-31',evidence:'Synthetic',reviewId:'r'});
 for(const r of rows){const v=calculateVat({version:1,asOf:'2026-12-06',policy:{currency:'MAD',scale:2,mode:'HALF_AWAY'},basis:r.basis,amount:decimal(r.amount),rate:a('rate',decimal(r.rate)),recovery:a('recovery',decimal(r.recovery)),evidenceId:'inv',paymentDate:'2026-12-15'});if(JSON.stringify(v.amounts)!==JSON.stringify(r.expected))throw Error('Oracle mismatch '+JSON.stringify(r));}
 return rows.length;
}

import {cashSchedule} from '../../src/domain/smartCalculator/cash.ts';
import {admittedOfficialCount,resolveOfficialRule,lookupReferenceFact} from '../../src/domain/smartCalculator/fiscalRegistry.ts';
const a=(id,value)=>({kind:'MANUAL',id,value,validFrom:'2026-01-01',validThrough:'2026-12-31',evidence:'Synthetic',reviewId:'r'});
const p={currency:'MAD',scale:2,mode:'HALF_AWAY'};
function verify(actual,expected){for(const [key,value] of Object.entries(expected))if(actual[key]!==value)throw Error('Oracle mismatch '+key+': '+actual[key]+' vs '+value);}
export function runAll(data){
 const vat=run(data.vat);
 for(const r of data.imports){const v=calculateImport({version:1,asOf:'2026-12-06',policy:p,origin:'Synthetic',regime:'Synthetic',hsCode:'123456',valuationEvidence:'Synthetic',customsComponents:[{evidenceId:'goods',currency:'USD',amount:decimal(r.amount),customsFx:a('cf',decimal(r.cf)),paymentFx:a('pf',decimal(r.pf))}],charges:[{evidenceId:'duty',kind:'DUTY',basis:'VALUE',parameter:a('duty',decimal(r.duty)),includedInVatBase:true},{evidenceId:'bank',kind:'BANK',basis:'FIXED',parameter:a('bank',decimal(r.fee)),includedInVatBase:false}],vatRate:a('vat',decimal(r.tax)),recovery:a('recovery',decimal(r.recovery)),paymentDate:'2026-12-15'});verify(v,r.expected);}
 const ev=(id,date,kind,n,obligationId='other')=>({id,date,kind,minor:String(n),obligationId,evidence:'Synthetic',certainty:'ASSUMED'});
 for(const r of data.cash){const v=cashSchedule({version:1,currency:'MAD',scale:2,start:'2026-12-01',end:'2026-12-31',openingMinor:String(r.opening),events:[ev('draw','2026-12-02','LOAN_DRAW',r.draw,'loan'),ev('purchase','2026-12-03','SUPPLIER',r.purchase),ev('lock','2026-12-04','GUARANTEE_LOCK',r.lock,'guarantee'),ev('sale','2026-12-05','SALE',r.sale),ev('release','2026-12-06','GUARANTEE_RELEASE',r.lock,'guarantee'),ev('repay','2026-12-07','PRINCIPAL',r.repay,'loan'),ev('interest','2026-12-08','INTEREST',r.interest,'loan')]});verify({...v,outstandingLoan:v.outstanding.find(x=>x.id==='loan').minor},r.expected);}
 const fact=lookupReferenceFact('MA','VAT_NORMAL_DOMESTIC','2026-12-06');
 if(fact.rule.value!=='0.2'||fact.application!=='REQUIRES_CASE_REVIEW')throw Error('reference gate');
 const c2=cashSchedule({version:2,currency:'MAD',scale:2,start:'2026-12-01',end:'2026-12-31',openingMinor:'1000',openingObligations:[{id:'loan',kind:'LOAN',minor:'10000',evidence:'Synthetic',certainty:'CONFIRMED'}],events:[ev('p1','2026-12-05','PRINCIPAL',2000,'loan'),ev('p2','2026-12-20','PRINCIPAL',1000,'loan')],installments:[{id:'inst',dueDate:'2026-12-10',kind:'PRINCIPAL',obligationId:'loan',minor:'4000',paymentEventIds:['p1','p2'],evidence:'Synthetic'}]});
 verify(c2,{closingMinor:'-2000',peakAdditionalCashMinor:'2000'});verify(c2.installments[0],{paidMinor:'3000',latePaidMinor:'1000',unpaidMinor:'1000',status:'OVERDUE_AT_HORIZON'});verify(c2.outstanding[0],{minor:'7000'});
 for(const hs of ['0910200010','0910200090']){const tariff=lookupReferenceFact('MA','DUTY_TDI_'+hs,'2026-12-06');if(tariff.rule.value!=='0.6'||tariff.application!=='REQUIRES_CASE_REVIEW')throw Error('tariff reference');}
 const tariff=lookupReferenceFact('MA','DUTY_TDI_0910200010','2026-12-06');
 const sourceImport=calculateImport({version:1,asOf:'2026-12-06',policy:p,origin:'Hypothetical nonpreferential origin',regime:'Hypothetical ordinary tariff',hsCode:'0910200010',valuationEvidence:'Synthetic value',customsComponents:[{evidenceId:'goods',currency:'USD',amount:'100',customsFx:a('cf','10'),paymentFx:a('pf','9.5')}],charges:[{evidenceId:'duty',kind:'DUTY',basis:'VALUE',parameter:{...a('duty',tariff.rule.value),evidence:'Source-backed hypothetical LF2026/ADII6702'},includedInVatBase:true},{evidenceId:'bank',kind:'BANK',basis:'FIXED',parameter:a('bank','10'),includedInVatBase:false}],vatRate:a('vat','0.2'),recovery:a('recovery','0.5'),paymentDate:'2026-12-15'});
 verify(sourceImport,{customsValueMinor:'100000',vatBaseMinor:'160000',vatMinor:'32000',cashOutMinor:'188000',economicMinor:'172000',status:'SIMULATION_MANUAL'});
 if(admittedOfficialCount!==0)throw Error('Unexpected official rules');
 let refused=false;try{resolveOfficialRule('MA','VAT','2026-12-06');}catch(e){refused=String(e).includes('RULE_NOT_ADMITTED');}if(!refused)throw Error('unadmitted rule accepted');
 return {vat,imports:data.imports.length,cash:data.cash.length,officialRules:admittedOfficialCount};
}
