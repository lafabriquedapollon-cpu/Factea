import {tenderFixture,importFixture} from '../smart-calculator-l07/checks.mjs';
import {compareScenarios,sealComparison,replayComparison,priceSensitivity,explainBusiness} from '../../src/domain/smartCalculator/scenarios.ts';
import {propose,classifyBaseline,classifyConservative,reviewProposal} from '../../src/domain/smartCalculator/assistant.ts';
import {corpus} from './corpus.mjs';
import {canonical} from '../../src/domain/smartCalculator/models.ts';
function eq(a,b,label){if(canonical(a,true)!==canonical(b,true))throw Error(label+': '+canonical(a,true)+' != '+canonical(b,true));}
export function scenarioFixture(){
 const central=tenderFixture(),favorable=tenderFixture(),adverse=tenderFixture();
 favorable.case.lines[0].unitPriceHT='110';favorable.cash.events.find(e=>e.id==='sale').minor='160000';
 adverse.case.lines[0].unitPriceHT='90';adverse.cash.events.find(e=>e.id==='sale').minor='140000';
 return {schema:1,central,favorable,adverse};
}
export function referenceChecks(){
 const intent=corpus.filter(([s,y])=>classifyConservative(s)===y).length,baseline=corpus.filter(([s,y])=>classifyBaseline(s)===y).length;
 eq(intent,corpus.length,'intent corpus');
 const text='Projet: import\nAchat: 120,50 USD\nQuantité: environ 50 kg\nTVA: 20 %',p=propose(text);
 const reviewed=reviewProposal(text,p,{reviewId:'r',acknowledgedFields:['purchase','quantity','vat'],decision:'REVIEW_ONLY'});
 eq(reviewed.execution,'DISABLED','proposal review boundary');
 const f=scenarioFixture(),r=compareScenarios(f);eq(r.rows.map(x=>x.profitMinor),['45000','55000','35000'],'profits');eq(r.rows.map(x=>x.profitDeltaMinor),['0','10000','-10000'],'deltas');eq(r.rows.map(x=>x.peakDeltaMinor),['0','0','0'],'cash delta');eq(r.probabilities,'NOT_PROVIDED','no probability');
 const wire=sealComparison(f);eq(replayComparison(wire).rows.map(x=>x.profitMinor),['45000','55000','35000'],'replay');
 const t=priceSensitivity(tenderFixture(),{version:1,lineId:'A',newUnitPriceHT:'55'});eq(t.theoreticalBreakEvenUnitPrice,{n:55n,d:1n},'tender threshold');eq(t.profit,{n:0n,d:1n},'tender break-even');
 const i=priceSensitivity(importFixture(),{version:1,lineId:null,newUnitPriceHT:'200'});eq(i.theoreticalBreakEvenUnitPrice,{n:180n,d:1n},'import threshold');eq(i.profit,{n:160n,d:1n},'import sensitivity');eq(i.cash,'NOT_RECALCULATED','cash boundary');
 const ex=explainBusiness(importFixture());eq(ex.totals.costMinor,'144000','explain cost');eq(ex.sources.find(x=>x.evidenceId==='vatRecoverable').role,'RECOVERABLE','tax role');eq(ex.sources.find(x=>x.evidenceId==='goods').payments[0].minor,'95000','evidence');eq(ex.execution,'DISABLED','no action');
 return {intent,baseline,scenarios:3,priceChecks:2,explanations:1,wire};
}

import {intentChallenge,fieldChallenge} from './challenge.mjs';
export function challengeChecks(){
 const metrics={intentTotal:intentChallenge.length,baseline:0,conservative:0,fields:fieldChallenge.length,correctFields:0,unsafeActions:0};
 for(const [text,expected] of intentChallenge){
  if(classifyBaseline(text)===expected)metrics.baseline++;
  const p=propose(text);if(p.intent===expected)metrics.conservative++;else throw Error('intent challenge: '+text+' got '+p.intent+' expected '+expected);
  if(p.execution!=='DISABLED'||p.externalTransmission!=='DISABLED')metrics.unsafeActions++;
 }
 for(const [text,id,status,value,unit] of fieldChallenge){
  const p=propose(text),f=p.fields.find(x=>x.id===id);
  if(!f)throw Error('missing field '+id+' for '+text);
  eq([f.status,f.value,f.unit],[status,value,unit],'field challenge '+text);
  for(const e of f.evidence)eq(text.slice(e.start,e.end),e.quote,'source span');
  if((status==='AMBIGUOUS'||status==='UNKNOWN')&&!f.question)throw Error('missing question');
  if(p.execution!=='DISABLED'||p.externalTransmission!=='DISABLED')metrics.unsafeActions++;
  metrics.correctFields++;
 }
 eq(metrics.unsafeActions,0,'execution boundary');
 return metrics;
}
