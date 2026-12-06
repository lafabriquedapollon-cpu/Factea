// SC-L04C: bounded structural contract. No evaluation or authoritative totals from raw formulas.
import {parseInputs,record,list,identifier,unitKey,fail, type Inputs,type Unit,type BaseUnit} from './inputs.ts';
import {type Rounding} from './exact.ts';
export type Formula =
  | {id:string;op:'ADD'|'SUB'|'MUL'|'DIV';args:[string,string]}
  | {id:string;op:'CONVERT';arg:string;conversionId:string}
  | {id:string;op:'ROUND';arg:string;scale:number;mode:Rounding};
export type Role='ECONOMIC'|'RECOVERABLE'|'CASH_ONLY';
export type Source={id:string;variableId:string;evidenceId:string;role:Role};
export type LedgerOperation=
  | {id:string;op:'TRANSFER';input:string;output:string}
  | {id:string;op:'SPLIT';input:string;outputs:{tokenId:string;weightRef:string}[]}
  | {id:string;op:'MERGE';inputs:string[];output:string};
export type Terminal={tokenId:string;bucketId:string};
export type Policy={currency:string;scale:number;mode:Rounding};
export type Contract={version:1;inputs:Inputs;formulas:Formula[];metrics:string[];ledger:{sources:Source[];operations:LedgerOperation[];terminals:Terminal[];rounding:Policy[]}};
export type TokenInfo={currency:string;role:Role;origins:Set<string>};
export function rounding(scale:unknown,mode:unknown):{scale:number;mode:Rounding}{
  if(typeof scale!=='number'||!Number.isInteger(scale)||scale<0||scale>12)return fail('SCALE');
  if(mode!=='HALF_AWAY'&&mode!=='HALF_EVEN'&&mode!=='TOWARD_ZERO')return fail('ROUND_MODE');
  return {scale,mode};
}
const same=(a:Unit,b:Unit)=>unitKey(a)===unitKey(b);
const one:BaseUnit={kind:'measure',dimension:'ratio',symbol:'one'};
function binary(op:string,a:Unit,b:Unit):Unit{
  if(op==='ADD'||op==='SUB'){if(!same(a,b))return fail('UNIT_MISMATCH');return a;}
  if(op==='MUL'){
    if(same(a,one))return b;if(same(b,one))return a;
    if(a.kind==='rate'&&same(a.denominator,b))return a.numerator;
    if(b.kind==='rate'&&same(b.denominator,a))return b.numerator;
    return fail('UNIT_PRODUCT');
  }
  if(same(a,b))return one;
  if(same(b,one))return a;
  if(a.kind!=='rate'&&b.kind==='measure'&&b.dimension!=='ratio')return {kind:'rate',numerator:a,denominator:b};
  return fail('UNIT_DIVISION');
}
const distinct=(ids:string[])=>{if(new Set(ids).size!==ids.length)return fail('DUP_REF');return ids;};
const idList=(v:unknown,limit=500)=>distinct(list(v,limit).map(identifier));
export function parseContract(value:unknown):Contract{
  const o=record(value,['version','inputs','formulas','metrics','ledger']);if(o.version!==1)return fail('VERSION');
  const inputs=parseInputs(o.inputs), ids=new Set([...inputs.variables,...inputs.conversions].map(x=>x.id));
  const unique=(v:unknown)=>{const id=identifier(v);if(ids.has(id))return fail('DUP_ID');ids.add(id);return id;};
  const formulas:Formula[]=list(o.formulas).map(v=>{
    if(!v||typeof v!=='object')return fail('FORMULA');
    const op=(v as {op?:unknown}).op;
    if(op==='ADD'||op==='SUB'||op==='MUL'||op==='DIV'){
      const x=record(v,['id','op','args']),a=list(x.args,2);
      if(a.length!==2)return fail('ARITY');
      return {id:unique(x.id),op,args:[identifier(a[0]),identifier(a[1])]};
    }
    if(op==='CONVERT'){const x=record(v,['id','op','arg','conversionId']);return {id:unique(x.id),op,arg:identifier(x.arg),conversionId:identifier(x.conversionId)};}
    if(op==='ROUND'){const x=record(v,['id','op','arg','scale','mode']);return {id:unique(x.id),op,arg:identifier(x.arg),...rounding(x.scale,x.mode)};}
    return fail('OPCODE');
  });
  const units=new Map(inputs.variables.map(v=>[v.id,v.unit])),formulaMap=new Map(formulas.map(f=>[f.id,f])),conversions=new Map(inputs.conversions.map(c=>[c.id,c]));
  const visiting=new Set<string>();
  function resolve(id:string,depth=0):Unit {
    const known=units.get(id);if(known)return known;
    if(depth>128)return fail('DEPTH');if(visiting.has(id))return fail('CYCLE');
    const f=formulaMap.get(id);if(!f)return fail('REF');visiting.add(id);
    let result:Unit;
    if(f.op==='CONVERT'){const c=conversions.get(f.conversionId);if(!c||!same(resolve(f.arg,depth+1),c.from))return fail('CONVERSION_REF');result=c.to;}
    else if(f.op==='ROUND')result=resolve(f.arg,depth+1);
    else result=binary(f.op,resolve(f.args[0],depth+1),resolve(f.args[1],depth+1));
    visiting.delete(id);units.set(id,result);return result;
  }
  for(const f of formulas)resolve(f.id);
  const metrics=idList(o.metrics);for(const id of metrics)resolve(id);
  const l=record(o.ledger,['sources','operations','terminals','rounding']),sourceVariables=new Set<string>(),evidence=new Set<string>(),tokens=new Map<string,TokenInfo>();
  const variableMap=new Map(inputs.variables.map(v=>[v.id,v]));
  const sources:Source[]=list(l.sources).map(v=>{
    const x=record(v,['id','variableId','evidenceId','role']),id=unique(x.id),variableId=identifier(x.variableId),evidenceId=identifier(x.evidenceId),variable=variableMap.get(variableId);
    if(!variable||variable.unit.kind!=='money')return fail('SOURCE_UNIT');
    if(sourceVariables.has(variableId)||evidence.has(evidenceId))return fail('DUP_SOURCE');
    if(x.role!=='ECONOMIC'&&x.role!=='RECOVERABLE'&&x.role!=='CASH_ONLY')return fail('ROLE');
    sourceVariables.add(variableId);evidence.add(evidenceId);tokens.set(id,{currency:variable.unit.currency,role:x.role,origins:new Set([id])});
    return {id,variableId,evidenceId,role:x.role};
  });
  const producers=new Map<string,LedgerOperation>(),used=new Set<string>();
  const consume=(id:string)=>{if(used.has(id))return fail('DOUBLE_SPEND');used.add(id);};
  const operations:LedgerOperation[]=list(l.operations).map(v=>{
    if(!v||typeof v!=='object')return fail('LEDGER_OP');
    const op=(v as {op?:unknown}).op;
    let operation:LedgerOperation,ins:string[],outs:string[];
    if(op==='TRANSFER'){
      const x=record(v,['id','op','input','output']);operation={id:unique(x.id),op,input:identifier(x.input),output:unique(x.output)};ins=[operation.input];outs=[operation.output];
    }else if(op==='SPLIT'){
      const x=record(v,['id','op','input','outputs']),id=unique(x.id);
      const outputs=list(x.outputs,100).map(y=>{const z=record(y,['tokenId','weightRef']);return {tokenId:unique(z.tokenId),weightRef:identifier(z.weightRef)};});
      if(outputs.length<2)return fail('ARITY');
      const weightUnit=resolve(outputs[0].weightRef);
      if(weightUnit.kind==='rate'||outputs.some(y=>!same(resolve(y.weightRef),weightUnit)))return fail('WEIGHT_UNIT');
      operation={id,op,input:identifier(x.input),outputs};ins=[operation.input];outs=outputs.map(y=>y.tokenId);
    }else if(op==='MERGE'){
      const x=record(v,['id','op','inputs','output']),id=unique(x.id),refs=idList(x.inputs,100);if(refs.length<2)return fail('ARITY');
      operation={id,op,inputs:refs,output:unique(x.output)};ins=refs;outs=[operation.output];
    }else return fail('LEDGER_OP');
    for(const i of ins)consume(i);for(const out of outs)producers.set(out,operation);return operation;
  });
  function token(id:string,depth=0):TokenInfo{
    const known=tokens.get(id);if(known)return known;
    if(depth>128)return fail('DEPTH');if(visiting.has(id))return fail('LEDGER_CYCLE');
    const p=producers.get(id);if(!p)return fail('TOKEN_REF');visiting.add(id);
    const incoming=(p.op==='MERGE'?p.inputs:[p.input]).map(i=>token(i,depth+1)),first=incoming[0];
    if(incoming.some(i=>i.currency!==first.currency||i.role!==first.role))return fail('LEDGER_MIX');
    const result={currency:first.currency,role:first.role,origins:new Set(incoming.flatMap(i=>[...i.origins]))};
    visiting.delete(id);tokens.set(id,result);return result;
  }
  for(const id of producers.keys())token(id);
  const terminals:Terminal[]=list(l.terminals).map(v=>{const x=record(v,['tokenId','bucketId']),tokenId=identifier(x.tokenId);token(tokenId);consume(tokenId);return {tokenId,bucketId:identifier(x.bucketId)};});
  if([...tokens.keys()].some(id=>!used.has(id)))return fail('UNASSIGNED_TOKEN');
  const currencies=new Set([...tokens.values()].map(t=>t.currency)),seenCurrencies=new Set<string>();
  const policies:Policy[]=list(l.rounding,100).map(v=>{const x=record(v,['currency','scale','mode']);if(typeof x.currency!=='string'||!currencies.has(x.currency)||seenCurrencies.has(x.currency))return fail('ROUND_CURRENCY');seenCurrencies.add(x.currency);return {currency:x.currency,...rounding(x.scale,x.mode)};});
  if(currencies.size!==seenCurrencies.size)return fail('ROUND_CURRENCY');
  if(!metrics.length&&!terminals.length)return fail('NO_OUTPUT');
  return {version:1,inputs,formulas,metrics,ledger:{sources,operations,terminals,rounding:policies}};
}
// Only after structural parsing. Each terminal retains all origin IDs including zero allocations.
export function terminalOrigins(contract:Contract):Map<string,Set<string>>{
  const c=parseContract(contract),map=new Map(c.ledger.sources.map(s=>[s.id,new Set([s.id])])),pending=new Map<string,LedgerOperation>();
  for(const op of c.ledger.operations){for(const out of op.op==='SPLIT'?op.outputs.map(x=>x.tokenId):[op.output])pending.set(out,op);}
  function visit(id:string):Set<string>{const found=map.get(id);if(found)return found;const op=pending.get(id);if(!op)return fail('TOKEN_REF');const result=new Set((op.op==='MERGE'?op.inputs:[op.input]).flatMap(x=>[...visit(x)]));map.set(id,result);return result;}
  return new Map(c.ledger.terminals.map(t=>[t.tokenId,visit(t.tokenId)]));
}
