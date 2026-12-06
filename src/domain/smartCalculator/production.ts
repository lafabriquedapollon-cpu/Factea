// SC-L05C. Physical reconciliation of a chain of transformations over the authoritative ledger.
import {parseContract,type LedgerOperation} from './contract.ts';
import {identifier,record,list,fail,unitKey,type Unit} from './inputs.ts';
import {rational,fromDecimal,add,sub,div,type Rational} from './exact.ts';
import {evaluate} from './engine.ts';
const equal=(a:Rational,b:Rational)=>a.n===b.n&&a.d===b.d;
type Quantity={value:Rational;unit:Unit};
export type StageReport={id:string;input:Rational;produced:Rational;loss:Rational;yield:Rational;unit:Unit;costPolicy:'ABSORB'|'ALLOCATE';valuation:'QUANTITY'|'EXPLICIT';outputs:{tokenId:string;quantity:Rational;kind:'PRODUCT'|'LOSS'}[]};
export function evaluateProduction(input:unknown,plan:unknown){
  const c=parseContract(input),p=record(plan,['version','stages']);if(p.version!==1)return fail('VERSION');
  const variables=new Map(c.inputs.variables.map(v=>[v.id,v])),ops=new Map(c.ledger.operations.map(o=>[o.id,o])),sourceIds=new Set(c.ledger.sources.map(s=>s.id));
  const producers=new Map<string,LedgerOperation>();for(const op of c.ledger.operations)for(const token of op.op==='SPLIT'?op.outputs.map(x=>x.tokenId):[op.output])producers.set(token,op);
  function qty(id:unknown):Quantity{
    const v=variables.get(identifier(id));if(!v||v.unit.kind!=='measure'||v.unit.dimension==='ratio'||v.value.state!=='confirmed')return fail('QUANTITY_REQUIRED');
    const value=fromDecimal(v.value.decimal);if(value.n<0n)return fail('NEGATIVE_QUANTITY');return {unit:v.unit,value};
  }
  const ids=new Set<string>(),outputQty=new Map<string,Quantity>(),reports:StageReport[]=[];
  const usedMaterial=new Set<string>(),usedFresh=new Set<string>(),usedStageOps=new Set<string>();
  const stages=list(p.stages,128);if(!stages.length)return fail('NO_STAGE');
  for(const row of stages){
    const x=record(row,['id','operationId','inputQuantityRef','lossQuantityRef','costPolicy','valuation','outputs']),id=identifier(x.id),operationId=identifier(x.operationId),op=ops.get(operationId);
    if(ids.has(id)||usedStageOps.has(operationId))return fail('DUP_STAGE');ids.add(id);usedStageOps.add(operationId);
    if(!op||op.op==='MERGE')return fail('STAGE_OPERATION');
    if(x.costPolicy!=='ABSORB'&&x.costPolicy!=='ALLOCATE')return fail('LOSS_POLICY');
    if(x.valuation!=='QUANTITY'&&x.valuation!=='EXPLICIT')return fail('VALUATION_POLICY');
    const input=qty(x.inputQuantityRef),loss=qty(x.lossQuantityRef);
    if(input.value.n<=0n||unitKey(input.unit)!==unitKey(loss.unit))return fail('QUANTITY_UNIT');
    // A new batch starts with fresh source tokens. A later step consumes exactly one prior
    // material output; an optional merge may add fresh costs, not another material batch.
    const incoming=producers.get(op.input),predecessors=incoming?.op==='MERGE'?incoming.inputs:[op.input];
    const material=predecessors.filter(t=>outputQty.has(t));
    if(material.length>1)return fail('MATERIAL_MERGE_UNSUPPORTED');
    if(material.length===1){
      const t=material[0],q=outputQty.get(t)!;
      if(usedMaterial.has(t)||unitKey(q.unit)!==unitKey(input.unit)||!equal(q.value,input.value))return fail('MATERIAL_CONTINUITY');
      usedMaterial.add(t);
    }
    for(const t of predecessors.filter(t=>!outputQty.has(t))){
      if(!sourceIds.has(t)||usedFresh.has(t))return fail('MATERIAL_SOURCE');
      usedFresh.add(t);
    }
    const expected=new Map(op.op==='SPLIT'?op.outputs.map(o=>[o.tokenId,o.weightRef]):[[op.output,null]]);
    const seen=new Set<string>();let produced=rational(0n),allocatedLoss=rational(0n);
    const outputs=list(x.outputs,100).map((z):StageReport['outputs'][number]=>{
      const o=record(z,['tokenId','quantityRef','kind']),tokenId=identifier(o.tokenId),q=qty(o.quantityRef);
      if(!expected.has(tokenId)||seen.has(tokenId)||q.value.n<=0n||unitKey(q.unit)!==unitKey(input.unit))return fail('STAGE_OUTPUT');
      if(o.kind!=='PRODUCT'&&o.kind!=='LOSS')return fail('OUTPUT_KIND');
      seen.add(tokenId);
      const weight=expected.get(tokenId);
      if(x.valuation==='QUANTITY'&&weight!==null&&weight!==o.quantityRef)return fail('QUANTITY_WEIGHT');
      if(o.kind==='LOSS'){if(x.costPolicy!=='ALLOCATE')return fail('LOSS_POLICY');allocatedLoss=add(allocatedLoss,q.value);}
      else{produced=add(produced,q.value);outputQty.set(tokenId,q);}
      return {tokenId,quantity:q.value,kind:o.kind};
    });
    if(seen.size!==expected.size||produced.n<=0n||!equal(add(produced,loss.value),input.value))return fail('MATERIAL_CONSERVATION');
    if(x.costPolicy==='ALLOCATE'&&!equal(allocatedLoss,loss.value))return fail('LOSS_CONSERVATION');
    // Explicit loss-cost tokens must be final, not recycled as sellable material.
    if(outputs.some(o=>o.kind==='LOSS'&&!c.ledger.terminals.some(t=>t.tokenId===o.tokenId)))return fail('LOSS_TERMINAL');
    reports.push({id,input:input.value,produced,loss:loss.value,yield:div(produced,input.value),unit:input.unit,costPolicy:x.costPolicy,valuation:x.valuation,outputs});
  }
  // A produced token must either become the next stage input or be terminal. No bypass.
  for(const token of outputQty.keys())if(!usedMaterial.has(token)&&!c.ledger.terminals.some(t=>t.tokenId===token))return fail('MATERIAL_UNASSIGNED');
  const evaluation=evaluate(c);
  return {stages:reports,evaluation,intermediateQuantities:'NON_ADDITIVE' as const};
}
