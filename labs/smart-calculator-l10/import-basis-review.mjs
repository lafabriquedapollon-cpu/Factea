// CGI 2026 art. 121 arithmetic reconciliation, NOT classification or fiscal certification.
// Only the declared, reviewed inventory is checked; source authenticity/completeness is not inferred.
import {calculateImport,day} from '../../src/domain/smartCalculator/fiscal.ts';
import {record,list,identifier,description,fail} from '../../src/domain/smartCalculator/inputs.ts';
const deny=code=>fail('IMPORT_BASIS_'+code);
const minor=v=>typeof v==='string'&&/^(0|[1-9]\d{0,47})$/.test(v)?v:deny('MINOR');
export function reconcileImportBasis(input,review){
 const r=record(review,['version','referenceEdition','declarationReference','reviewedOn','eventDate','origin','regime','hsCode','customsValueMinor','entryTaxesComplete','valuationReconciled','outsideCostsReviewed','entryTaxes']);
 if(r.version!==1||r.referenceEdition!=='CGI_2026_ART_121')deny('VERSION');
 description(r.declarationReference);
 if(r.entryTaxesComplete!==true||r.valuationReconciled!==true||r.outsideCostsReviewed!==true)deny('REVIEW_REQUIRED');
 const event=day(r.eventDate),checked=day(r.reviewedOn);
 if(!event.startsWith('2026-')||checked<event||checked>'2026-12-09')deny('REFERENCE_SCOPE');
 const calc=calculateImport(input);
 if(calc.policy.currency!=='MAD'||calc.policy.scale!==2||calc.asOf!==event||calc.origin!==r.origin||calc.regime!==r.regime||calc.hsCode!==r.hsCode)deny('DECLARATION_SCOPE');
 if(calc.customsValueMinor!==minor(r.customsValueMinor))deny('CUSTOMS_VALUE');
 const ids=new Set(),lines=new Set();
 const expected=list(r.entryTaxes,100).map(v=>{
  const x=record(v,['evidenceId','sourceLine','kind','minor']);
  const id=identifier(x.evidenceId),line=description(x.sourceLine);
  if(ids.has(id)||lines.has(line))deny('DUPLICATE_LINE');
  ids.add(id);lines.add(line);
  if(x.kind!=='DUTY'&&x.kind!=='OTHER_TAX')deny('TAX_KIND');
  return {id,kind:x.kind,minor:minor(x.minor)};
 });
 const taxes=calc.charges.filter(c=>c.kind==='DUTY'||c.kind==='OTHER_TAX');
 // This narrow model permits other costs only outside the declared customs value and outside import VAT.
 // If an additional cost belongs in customs valuation, reconcile it there first; do not count it twice.
 if(taxes.some(c=>!c.includedInVatBase)||calc.charges.some(c=>(c.kind==='BANK'||c.kind==='SERVICE')&&c.includedInVatBase))deny('INCLUSION');
 if(taxes.length!==expected.length||expected.some(x=>!taxes.some(c=>c.evidenceId===x.id&&c.kind===x.kind&&c.minor.toString()===x.minor)))deny('TAX_INVENTORY');
 const expectedBase=BigInt(calc.customsValueMinor)+expected.reduce((sum,x)=>sum+BigInt(x.minor),0n);
 if(expectedBase.toString()!==calc.vatBaseMinor)deny('TOTAL');
 return {status:'RECONCILED_MANUAL_ONLY',referenceEdition:r.referenceEdition,declarationReference:r.declarationReference,reviewedOn:checked,inventoryRows:expected.length,vatBaseMinor:calc.vatBaseMinor,sourceAuthenticity:'NOT_VERIFIED',legalApplicability:'NOT_VERIFIED',taxCompleteness:'DECLARED_ONLY',calculation:calc};
}
