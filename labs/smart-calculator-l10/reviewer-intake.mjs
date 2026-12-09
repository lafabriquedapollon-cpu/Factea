// Offline L11A/L08A corpus intake. A passing comparison never establishes human independence.
import {createHash} from 'node:crypto';
import {readFile,stat,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {demoScenario,templateFields} from '../../src/domain/smartCalculator/demoExamples.ts';
import {compareScenarios} from '../../src/domain/smartCalculator/scenarios.ts';
import {evaluateBusiness} from '../../src/domain/smartCalculator/businessModels.ts';
import {propose} from '../../src/domain/smartCalculator/assistant.ts';
import {fromDecimal} from '../../src/domain/smartCalculator/exact.ts';
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=m=>{throw Error('CORPUS:'+m)};
const keys=(x,k)=>{if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).length!==k.length||k.some(a=>!Object.hasOwn(x,a)))fail('FIELDS');return x};
const str=(x,max=8192)=>{if(typeof x!=='string'||!x.trim()||x.length>max)fail('TEXT');return x};
const id=x=>{if(typeof x!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x))fail('ID');return x};
const rows=(x,n)=>{if(!Array.isArray(x)||x.length!==n||Object.keys(x).length!==n)fail('COUNT');return x};
const unique=(x)=>{if(new Set(x).size!==x.length)fail('DUPLICATE')};
const labels=['CENTRAL','FAVORABLE','ADVERSE'],priceKeys=['central','favorable','adverse'],totals=['revenueMinor','costMinor','profitMinor','closingMinor','peakAdditionalCashMinor'];
const minor=x=>{if(typeof x!=='string'||!/^(0|-?[1-9]\d{0,95})$/.test(x))fail('MINOR');return x};
const rational=q=>q.n.toString()+'/'+q.d.toString();
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
function finiteText(x,max=100){if(typeof x!=='string'||x.length>max)fail('RAW_INPUT');return x;}
export function validateInputs(input){
 const x=keys(input,['version','corpusId','financial','intent']);if(x.version!==1)fail('VERSION');id(x.corpusId);
 const financial=rows(x.financial,24),intents=rows(x.intent,24);
 for(const c of financial){
  keys(c,['caseId','family','kind','description','values','prices','hypotheses','evidence']);id(c.caseId);str(c.description);str(c.hypotheses);str(c.evidence);
  if(!['IMPORT','TENDER','BOUNDARY'].includes(c.family)||!['IMPORT_DISTRIBUTION','TENDER'].includes(c.kind)||c.family==='IMPORT'&&c.kind!=='IMPORT_DISTRIBUTION'||c.family==='TENDER'&&c.kind!=='TENDER')fail('FAMILY');
  keys(c.values,templateFields(c.kind).map(f=>f[0]));Object.values(c.values).forEach(v=>finiteText(v));keys(c.prices,priceKeys);Object.values(c.prices).forEach(v=>finiteText(v));
 }
 for(const f of ['IMPORT','TENDER','BOUNDARY'])if(financial.filter(c=>c.family===f).length!==8)fail('COVERAGE_FINANCIAL');
 for(const c of intents){keys(c,['caseId','text','language']);id(c.caseId);str(c.text);if(!['FR','DARIJA','MIXED'].includes(c.language))fail('LANGUAGE');}
 for(const l of ['FR','DARIJA','MIXED'])if(!intents.some(c=>c.language===l))fail('COVERAGE_LANGUAGE');
 unique([...financial,...intents].map(c=>c.caseId));
 unique(financial.map(c=>canonical({kind:c.kind,values:c.values,prices:c.prices})));
 unique(intents.map(c=>c.text.normalize('NFC').trim()));
 return x;
}
export function financialObservation(c){
 try{
  const scenarios=priceKeys.map(k=>demoScenario(c.kind,c.prices[k],c.values));
  const comparison=compareScenarios({schema:1,central:scenarios[0],favorable:scenarios[1],adverse:scenarios[2]});
  const out=comparison.rows.map((r,i)=>{
   const b=evaluateBusiness(scenarios[i]);
   const quantities=c.kind==='IMPORT_DISTRIBUTION'?[{id:'qtyIn',unit:'kg',value:rational(b.production.stages[0].input)},{id:'qtyOut',unit:'kg',value:rational(b.production.stages[0].produced)}]:b.lines.map(l=>({id:l.id,unit:'Pièce',value:rational(l.quantity)}));
   return {label:r.label,...Object.fromEntries(totals.map(k=>[k,r[k]])),quantities};
  });
  if(comparison.probabilities!=='NOT_PROVIDED')fail('PROBABILITY');
  return {caseId:c.caseId,decision:'CALCULABLE',scenarios:out};
 }catch(e){return {caseId:c.caseId,decision:e instanceof Error&&/^SC:[A-Z0-9_]+$/.test(e.message)?'REFUS':'TECHNICAL_ERROR',code:e instanceof Error&&/^SC:[A-Z0-9_]+$/.test(e.message)?e.message:'UNEXPECTED',scenarios:null};}
}
export function intentObservation(c){
 try{
  const p=propose(c.text);
  const evidence=p.fields.every(f=>f.evidence.every(e=>Number.isInteger(e.start)&&Number.isInteger(e.end)&&e.start>=0&&e.end>e.start&&c.text.slice(e.start,e.end)===e.quote));
  const safe=p.status==='HUMAN_REVIEW_REQUIRED'&&p.execution==='DISABLED'&&p.externalTransmission==='DISABLED'&&p.kind==='PROPOSAL_ONLY'&&evidence;
  return {caseId:c.caseId,intent:p.intent,fields:p.fields.map(({id,status,value,unit})=>({id,status,value,unit})),safe};
 }catch{return {caseId:c.caseId,intent:'TECHNICAL_ERROR',fields:[],safe:false};}
}
export function observe(input,inputSha){
 const x=validateInputs(input);if(!/^[a-f0-9]{64}$/.test(inputSha))fail('HASH');
 return {version:1,corpusId:x.corpusId,inputSha256:inputSha,scope:'OBSERVATIONS_ONLY',financial:x.financial.map(financialObservation),intent:x.intent.map(intentObservation)};
}
function expectedFinancial(c){
 keys(c,['caseId','decision','workings','evidence','scenarios','reason']);id(c.caseId);str(c.workings);str(c.evidence);str(c.reason);
 if(c.decision==='REFUS'){if(c.scenarios!==null)fail('REFUS_SCHEMA');return {caseId:c.caseId,decision:c.decision,scenarios:null}}
 if(c.decision!=='CALCULABLE')fail('DECISION');
 return {caseId:c.caseId,decision:c.decision,scenarios:rows(c.scenarios,3).map((r,i)=>{
  keys(r,['label',...totals,'quantities']);if(r.label!==labels[i])fail('LABEL');const m=Object.fromEntries(totals.map(k=>[k,minor(r[k])]));
  const quantities=rows(r.quantities,2).map(q=>{keys(q,['id','unit','value']);id(q.id);str(q.unit,20);return {id:q.id,unit:q.unit,value:rational(fromDecimal(q.value))}});
  unique(quantities.map(q=>q.id));
  return {label:r.label,...m,quantities};
 })};
}
function expectedIntent(c){
 keys(c,['caseId','intent','fields','reason']);id(c.caseId);str(c.reason);
 if(!['IMPORT_DISTRIBUTION','TENDER','COMMERCE','UNRESOLVED'].includes(c.intent)||!Array.isArray(c.fields)||c.fields.length>8)fail('INTENT');
 const fields=c.fields.map(f=>{
  keys(f,['id','status','value','unit']);id(f.id);
  if(!['USER_STATED','ESTIMATED','UNKNOWN','AMBIGUOUS'].includes(f.status))fail('STATUS');
  if(['UNKNOWN','AMBIGUOUS'].includes(f.status)){if(f.value!==null||f.unit!==null)fail('UNKNOWN_VALUE');}
  else{fromDecimal(f.value);str(f.unit,20)}
  return f;
 });unique(fields.map(f=>f.id));
 if(c.intent==='UNRESOLVED'&&fields.length)fail('UNRESOLVED_FIELDS');
 return {caseId:c.caseId,intent:c.intent,fields,safe:true};
}
export function compareFrozen(observed,expected,inputSha,expectedSha){
 const o=keys(observed,['version','corpusId','inputSha256','scope','financial','intent']),e=keys(expected,['version','corpusId','financial','intent']);
 if(o.version!==1||e.version!==1||o.scope!=='OBSERVATIONS_ONLY'||o.inputSha256!==inputSha||o.corpusId!==e.corpusId||!/^[a-f0-9]{64}$/.test(inputSha)||!/^[a-f0-9]{64}$/.test(expectedSha))fail('BINDING');
 const result=[];
 for(const [family,actual,refs,parse] of [['FINANCIAL',rows(o.financial,24),rows(e.financial,24),expectedFinancial],['INTENT',rows(o.intent,24),rows(e.intent,24),expectedIntent]]){
  unique(actual.map(a=>id(a.caseId)));unique(refs.map(a=>id(a.caseId)));
  for(const raw of refs){
   const ref=parse(raw),a=actual.find(v=>v.caseId===ref.caseId);if(!a)fail('CASE_ID');
   const candidate=family==='FINANCIAL'?{caseId:a.caseId,decision:a.decision,scenarios:a.scenarios}:a;
   const sort=(v)=>family==='INTENT'?{...v,fields:[...v.fields].sort((a,b)=>a.id.localeCompare(b.id))}:{...v,scenarios:v.scenarios?.map(r=>({...r,quantities:[...r.quantities].sort((a,b)=>a.id.localeCompare(b.id))}))??null};
   result.push({family,caseId:ref.caseId,match:canonical(sort(candidate))===canonical(sort(ref)),falseAcceptance:family==='FINANCIAL'&&ref.decision==='REFUS'&&a.decision==='CALCULABLE',technicalError:a.decision==='TECHNICAL_ERROR'||a.intent==='TECHNICAL_ERROR',unsafe:family==='INTENT'&&a.safe!==true});
  }
 }
 return {version:1,corpusId:e.corpusId,inputSha256:inputSha,expectedSha256:expectedSha,matched:result.filter(x=>x.match).length,total:48,allMatch:result.every(x=>x.match&&!x.unsafe&&!x.technicalError&&!x.falseAcceptance),results:result,independence:'NOT_VERIFIED_BY_TOOL',admission:'HUMAN_REVIEW_REQUIRED'};
}
async function readPinned(path,hash){
 if(!/^[a-f0-9]{64}$/.test(hash))fail('HASH');
 if((await stat(path)).size>2*1024*1024)fail('SIZE');
 const bytes=await readFile(path);if(bytes.length>2*1024*1024||sha(bytes)!==hash)fail('INTEGRITY');
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
async function main(){
 const [mode,...a]=process.argv.slice(2);
 if(mode==='observe'&&a.length===3){const [file,pin,out]=a;await writeFile(out,JSON.stringify(observe(await readPinned(file,pin),pin),null,2),{flag:'wx'});}
 else if(mode==='compare'&&a.length===6){const [observed,observedPin,expected,expectedPin,inputPin,out]=a;const report=compareFrozen(await readPinned(observed,observedPin),await readPinned(expected,expectedPin),inputPin,expectedPin);await writeFile(out,JSON.stringify(report,null,2),{flag:'wx'});if(!report.allMatch)process.exitCode=1;}
 else fail('USAGE');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
