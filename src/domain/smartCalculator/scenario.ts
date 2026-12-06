// SC-L07 replay boundary, full model + explicit parameters + result. No storage or authenticity claim.
import {record,list,identifier,fail} from './inputs.ts';
import {parseModel,canonical,readCanonical} from './models.ts';
import {sealReviewedSnapshot,exportValidated} from './snapshot.ts';
import {engineV1,evaluate} from './engine.ts';
import {evaluateProduction} from './production.ts';
import {financialIndicators} from './indicators.ts';
import {calculateVat,calculateImport} from './fiscal.ts';
import {cashSchedule} from './cash.ts';
const VERSION='scScenarioV1';
export function evaluateScenario(input:unknown){
 const x=record(input,['schema','model','draft','review','production','indicators','imports','vat','cash','tender']);
 if(x.schema!==1)return fail('SCENARIO_VERSION');
 const model=parseModel(x.model),active=new Set(model.profiles);
 const imports=list(x.imports,100),vat=list(x.vat,100);
 for(const [profile,present] of [['IMPORT',imports.length>0],['VAT',vat.length>0],['TRANSFORM',x.production!==null],['DISTRIBUTE',x.indicators!==null],['CASH',x.cash!==null],['TENDER',x.tender!==null]] as const){
  if(active.has(profile)!==present)return fail('PROFILE_INPUT');
 }
 // TENDER is reserved until the BPU/DQE reference model is implemented.
 if(x.tender!==null)return fail('TENDER_NOT_READY');
 const base=sealReviewedSnapshot(x.draft,x.review,engineV1),ledger=evaluate(base.contract);
 const production=x.production===null?null:evaluateProduction(base.contract,x.production);
 const indicators=x.indicators===null?null:financialIndicators(base.contract,x.indicators);
 const fiscalImports=imports.map(calculateImport),fiscalVat=vat.map(calculateVat),cash=x.cash===null?null:cashSchedule(x.cash);
 // Full result is explicitly a simulation, not a reconciled model yet. L07B/C will enforce
 // cross-layer evidence and amount reconciliation. Never expose as authoritative product totals.
 const result={scope:'UNRECONCILED_COMPONENTS' as const,fiscalStatus:'MANUAL_ONLY' as const,base:exportValidated(base,engineV1),ledger,production,indicators,imports:fiscalImports,vat:fiscalVat,cash};
 return {version:VERSION,model,result};
}
export function sealScenario(input:unknown):string{
 const detached=readCanonical(canonical(input));
 return canonical({schema:1,kind:'scenarioReplay',input:detached,output:evaluateScenario(detached)},true);
}
export function replayScenario(wire:unknown){
 const x=record(readCanonical(wire),['schema','kind','input','output']);
 if(x.schema!==1||x.kind!=='scenarioReplay'||sealScenario(x.input)!==wire)return fail('SCENARIO_REPLAY');
 return x.output;
}
