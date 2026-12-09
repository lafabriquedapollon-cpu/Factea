// Documentary calculation, CGI 2026 arts 101,104,106; ordinary operating purchases only.
// Declared evidence and turnover categories are not independently authenticated.
import {record,description,identifier,fail} from '../../src/domain/smartCalculator/inputs.ts';
import {day} from '../../src/domain/smartCalculator/fiscal.ts';
const deny=c=>fail('VAT_RECOVERY_REVIEW_'+c);
const money=v=>typeof v==='string'&&/^(0|[1-9]\d{0,23})$/.test(v)?BigInt(v):deny('MINOR');
const gcd=(a,b)=>{while(b){const t=a%b;a=b;b=t}return a};
export function reviewVatRecovery(raw){
 const x=record(raw,['version','edition','eventDate','reviewedOn','purchaseKind','purchaseReference','paymentReference','vatMinor','paidVatMinor','operatingPurchase','exclusionsReviewed','paymentReviewed','beneficiaryReviewed','activity','turnover']);
 if(x.version!==1||x.edition!=='CGI_2026_ART_104')deny('VERSION');
 const event=day(x.eventDate),reviewed=day(x.reviewedOn);
 if(!event.startsWith('2026-')||reviewed<event||reviewed>'2026-12-09')deny('DATE');
 if(!['DOMESTIC_PAID_INVOICE','DIRECT_IMPORT_PAID'].includes(x.purchaseKind))deny('SCOPE');
 description(x.purchaseReference);description(x.paymentReference);
 if(x.operatingPurchase!==true||x.exclusionsReviewed!==true||x.paymentReviewed!==true||x.beneficiaryReviewed!==true)deny('EVIDENCE_REVIEW');
 const vat=money(x.vatMinor),paid=money(x.paidVatMinor);
 if(vat!==paid)deny('FULL_PAYMENT_ONLY');
 let n,d;
 if(x.activity==='NO_RIGHT_DECLARED'||x.activity==='FULL_RIGHT_DECLARED'){
  if(x.turnover!==null)deny('TURNOVER_SCOPE');
  n=x.activity==='FULL_RIGHT_DECLARED'?1n:0n;d=1n;
 }else if(x.activity==='MIXED_EXISTING'){
  const t=record(x.turnover,['year','reference','classificationReviewed','complete','taxableIncludingVatMinor','art92and94IncludingTheoreticalVatMinor','art91Minor','outsideScopeMinor']);
  if(t.year!==2025||t.classificationReviewed!==true||t.complete!==true)deny('TURNOVER_REVIEW');
  description(t.reference);
  n=money(t.taxableIncludingVatMinor)+money(t.art92and94IncludingTheoreticalVatMinor);
  d=n+money(t.art91Minor)+money(t.outsideScopeMinor);
  if(d===0n)deny('ZERO_TURNOVER');
  const g=gcd(n,d);n/=g;d/=g;
 }else deny('ACTIVITY_SCOPE');
 // Simulation rounding at the cent, half up for nonnegative amounts; not a tax filing rule.
 const rec=(2n*vat*n+d)/(2n*d);
 return {status:'DOCUMENTARY_SIMULATION_ONLY',edition:x.edition,prorata:{numerator:n.toString(),denominator:d.toString()},vatMinor:vat.toString(),potentialDeductionMinor:rec.toString(),nonRecoverableScenarioMinor:(vat-rec).toString(),automaticRefundMinor:'0',sourceAuthenticity:'NOT_VERIFIED',legalEntitlement:'NOT_VERIFIED',rounding:'SIMULATION_HALF_UP_CENT',purchaseReference:x.purchaseReference,paymentReference:x.paymentReference};
}
