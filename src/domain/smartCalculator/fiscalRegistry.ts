// SC-L06D. Technical reference catalogue; no statutory rules admitted.
import {record,list,identifier,description,decimal,fail} from './inputs.ts';
import {day} from './fiscal.ts';
import {fromDecimal} from './exact.ts';
type Rule={id:string;version:number;jurisdiction:string;key:string;value:string;validFrom:string;validThrough:string;reviewThrough:string;references:{publisher:string;document:string;locator:string;url:string}[];reviewId:string};
export function parseReferenceCandidates(input:unknown):Rule[]{
 const o=record(input,['schema','rules']);if(o.schema!==1)return fail('VERSION');
 const keys=new Set<string>();
 const rules=list(o.rules,500).map(v=>{
  const r=record(v,['id','version','jurisdiction','key','value','validFrom','validThrough','reviewThrough','references','reviewId']);
  const id=identifier(r.id),key=identifier(r.key),jurisdiction=identifier(r.jurisdiction),version=r.version;
  if(typeof version!=='number'||!Number.isSafeInteger(version)||version<1)return fail('RULE_VERSION');
  const identity=id+':'+version;if(keys.has(identity))return fail('RULE_DUPLICATE');keys.add(identity);
  const value=decimal(r.value);if(fromDecimal(value).n<0n)return fail('NEGATIVE');
  const validFrom=day(r.validFrom),validThrough=day(r.validThrough),reviewThrough=day(r.reviewThrough);
  if(validFrom>validThrough||reviewThrough<validFrom)return fail('RULE_WINDOW');
  const references=list(r.references,10).map(s=>{const x=record(s,['publisher','document','locator','url']);const url=description(x.url);let parsed:URL;try{parsed=new URL(url);}catch{return fail('RULE_URL');}if(parsed.protocol!=='https:'||parsed.username||parsed.password)return fail('RULE_URL');return {publisher:identifier(x.publisher),document:description(x.document),locator:description(x.locator),url};});
  if(new Set(references.map(x=>x.publisher)).size<2||new Set(references.map(x=>x.url)).size<2)return fail('RULE_SOURCES');
  return {id,version,jurisdiction,key,value,validFrom,validThrough,reviewThrough,references,reviewId:identifier(r.reviewId)};
 });
 for(let i=0;i<rules.length;i++)for(let j=i+1;j<rules.length;j++){const a=rules[i],b=rules[j];if(a.jurisdiction===b.jurisdiction&&a.key===b.key&&a.validFrom<=b.validThrough&&b.validFrom<=a.validThrough)return fail('RULE_CONFLICT');}
 return rules;
}
// This constant is deliberately empty. Candidate metadata cannot prove statutory authority.
const ADMITTED:readonly Rule[]=Object.freeze([]);
export function resolveOfficialRule(jurisdiction:unknown,key:unknown,date:unknown){
 const j=identifier(jurisdiction),k=identifier(key),d=day(date);
 const active=ADMITTED.filter(r=>r.jurisdiction===j&&r.key===k&&r.validFrom<=d&&d<=r.validThrough&&d<=r.reviewThrough);
 if(active.length!==1)return fail('RULE_NOT_ADMITTED');
 return active[0];
}
export const admittedOfficialCount=ADMITTED.length;

// Source-backed reference fact, not an applicability decision. Review coverage ends at
// the date of this source comparison; this is not a statutory expiration date.
// Do not feed this directly into calculateVat as an official tax decision.
const referenceFacts=parseReferenceCandidates({schema:1,rules:[{
 id:'maVatNormal2026',version:1,jurisdiction:'MA',key:'VAT_NORMAL_DOMESTIC',value:'0.2',
 validFrom:'2026-01-01',validThrough:'2026-12-31',reviewThrough:'2026-12-06',
 references:[
 {publisher:'SGG',document:'BO 7465 bis, loi de finances 50-25',locator:'16-12-2025, p.3831 art.7 I (effective date), p.3834 CGI art.99 A',url:'https://www.sgg.gov.ma/BO/FR/2873/2025/BO_7465-bis_fr.pdf#page=26'},
 {publisher:'MEF_DGI',document:'CGI 2026',locator:'Article 99 A (Article 98 abrogated), consolidated text',url:'https://www.finances.gov.ma/Publication/dgi/2025/cgi-2026-fr.pdf#page=178'}
 ],reviewId:'sourceComparison20261206'
},
 ...['0910200010','0910200090'].map(hs=>({
 id:'maDuty'+hs+'2026',version:1,jurisdiction:'MA',key:'DUTY_TDI_'+hs,value:'0.6',
 validFrom:'2026-01-01',validThrough:'2026-12-31',reviewThrough:'2026-12-06',
 references:[
 {publisher:'MEF_BO',document:'BO 7465 bis, loi de finances 50-25',locator:'16-12-2025, art.4, p.3824, safran, tarif 60%',url:'https://www.finances.gov.ma/Publication/db/2025/BO_7465-bis_fr.pdf'},
 {publisher:'ADII',document:'Circulaire 6702/210 du 26-12-2025',locator:'II.3 p.5, safran 0910.20.00.10 et 0910.20.00.90, 60%',url:'https://www.finances.gov.ma/Publication/adii/2025/circulaire_97273.pdf#page=5'}
 ],reviewId:'sourceComparison20261206'
 }))
]});
export function lookupReferenceFact(jurisdiction:unknown,key:unknown,date:unknown){
 const j=identifier(jurisdiction),k=identifier(key),d=day(date);
 const active=referenceFacts.filter(r=>r.jurisdiction===j&&r.key===k&&r.validFrom<=d&&d<=r.validThrough&&d<=r.reviewThrough);
 if(active.length!==1)return fail('REFERENCE_UNAVAILABLE');
 return {kind:'REFERENCE_ONLY' as const,application:'REQUIRES_CASE_REVIEW' as const,rule:JSON.parse(JSON.stringify(active[0])) as Rule};
}
