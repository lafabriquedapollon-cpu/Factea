import assert from 'node:assert/strict';
import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {engines} from './engine.mjs';
const make=()=>({inputs:[],nodes:[],outputs:[]});
function input(p,id,value,unit='1',source,certainty='CONFIRMED'){p.inputs.push({id,value,unit,certainty,...(source?{source}:{})});return id}
function op(p,id,kind,args,stage='custom',slot){p.nodes.push({id,op:kind,args,stage,...(slot===undefined?{}:{slot})});return id}
function plan(f){
 const p=make(),x=f.x;input(p,'one','1');
 if(f.family==='import'){
  for(const [id,u,source] of [['qty','kg'],['loss','1'],['buy','USD','purchaseSource'],['fx','MAD/USD'],['freight','MAD','freightSource'],['transform','MAD','transformSource'],['vat','1'],['rec','1'],['margin','1']])input(p,id,x[id],u,source);
  op(p,'buyMad','MUL',['buy','fx'],'purchase');
  op(p,'base','SUM_COST',['buyMad','freight','transform'],'purchase');
  op(p,'tax','MUL',['base','vat'],'purchase');
  op(p,'nonrecRate','SUB',['one','rec'],'purchase');
  op(p,'nonrec','MUL',['tax','nonrecRate'],'purchase');
  op(p,'cost','ADD',['base','nonrec'],'purchase');
  op(p,'recoverable','MUL',['tax','rec'],'purchase');
  op(p,'yield','SUB',['one','loss'],'transform');
  op(p,'sellable','MUL',['qty','yield'],'transform');
  op(p,'unitCost','DIV',['cost','sellable'],'pricing');
  op(p,'marginDen','SUB',['one','margin'],'pricing');
  op(p,'target','DIV',['cost','marginDen'],'pricing');
  op(p,'cash','ADD',['base','tax'],'cash');
  p.outputs=['cost','cash','sellable','unitCost','target','recoverable'];
 }else if(f.family==='tender'){
  for(const [id,u,source] of [['qty','item'],['unit','MAD/item','unitSource'],['labor','MAD','laborSource'],['overhead','MAD','overheadSource'],['risk','1'],['margin','1'],['guarantee','MAD','guaranteeSource']])input(p,id,x[id],u,source);
  op(p,'materials','MUL',['qty','unit'],'tender');
  op(p,'base','SUM_COST',['materials','labor','overhead'],'tender');
  op(p,'riskCost','MUL',['base','risk'],'tender');
  op(p,'cost','ADD',['base','riskCost'],'tender');
  op(p,'marginDen','SUB',['one','margin'],'pricing');
  op(p,'target','DIV',['cost','marginDen'],'pricing');
  op(p,'unitCost','DIV',['cost','qty'],'pricing');
  op(p,'cash','ADD',['cost','guarantee'],'cash');
  p.outputs=['cost','target','cash','unitCost'];
 }else{
  input(p,'total',x.total,'MAD','sharedSource');for(let i=0;i<3;i++)input(p,'w'+i,x['w'+i],'kg');
  for(let i=0;i<3;i++)op(p,'s'+i,'ALLOC',['total','w0','w1','w2'],'purchase',i);
  op(p,'sum01','ADD',['s0','s1'],'purchase');op(p,'sum','ADD',['sum01','s2'],'purchase');
  p.outputs=['s0','s1','s2','sum'];
 }
 return p;
}
const path=new URL('./fixtures.generated.json',import.meta.url),fixtureBytes=fs.readFileSync(path),fixtures=JSON.parse(fixtureBytes);
const fixed=(v,u='MAD',certainty='CONFIRMED')=>({value:v,unit:u,certainty});
const strip=r=>Object.fromEntries(Object.entries(r).map(([id,{value,unit,certainty}])=>[id,{value,unit,certainty}]));
function two(a='1',b='2',ua='MAD',ub='MAD',kind='ADD'){const p=make();input(p,'a',a,ua,'sa',a===null?'UNKNOWN':'CONFIRMED');input(p,'b',b,ub,'sb',b===null?'UNKNOWN':'CONFIRMED');op(p,'out',kind,['a','b']);p.outputs=['out'];return p}
const negative=[];
function bad(name,p,code){negative.push({name,p,code})}
bad('dimension',two('1','1','MAD','kg'),'UNIT_MISMATCH');
bad('divide-zero',two('1','0','MAD','1','DIV'),'DIV_ZERO');
bad('invalid-decimal',two('1e3','1'),'DECIMAL');
bad('malicious-op',two('1','2','MAD','MAD','constructor'),'OP');
{const p=two();p.inputs[1].id='a';bad('duplicate-id',p,'DUP_ID')}
{const p=two();p.inputs[1].source='sa';bad('duplicate-source',p,'DUP_SOURCE')}
{const p=two();p.nodes[0].args[1]='missing';bad('missing-reference',p,'MISSING_REF')}
{const p=two();p.nodes[0].args[1]='out';bad('cycle',p,'CYCLE')}
{const p=two('1','2','MAD','MAD','SUM_COST');p.nodes[0].args=['a','a'];bad('double-count',p,'DOUBLE_COUNT')}
{const p=two('1','2');p.inputs[0].certainty='UNKNOWN';bad('false-unknown',p,'CERTAINTY')}
{const p=two('1','2');p.nodes[0].extra='evil';bad('extra-field',p,'SCHEMA')}
{const p=two('999999999999999999999999','999999999999999999999999','1','1','MUL');let prev='out';for(let i=0;i<7;i++){op(p,'big'+i,'MUL',[prev,'a']);prev='big'+i}p.outputs=[prev];bad('overflow',p,'OVERFLOW')}
{const p=make();input(p,'total','1','MAD');input(p,'w','0','kg');op(p,'out','ALLOC',['total','w'],'purchase',0);p.outputs=['out'];bad('zero-allocation-weight',p,'ALLOC_WEIGHTS')}
{const p=make();input(p,'total','0.001','MAD');input(p,'w','1','kg');op(p,'out','ALLOC',['total','w'],'purchase',0);p.outputs=['out'];bad('fractional-cent',p,'ALLOC_CENTS')}
const positives=[
 {name:'unknown propagation',p:two(null,'2'),expected:{out:fixed(null,'MAD','UNKNOWN')}},
 {name:'exact decimal',p:two('0.1','0.2'),expected:{out:fixed('3/10')}},
 {name:'ratio units',p:two('3','2','MAD','kg','DIV'),expected:{out:fixed('3/2','MAD/kg')}},
 {name:'estimated',p:two('1','2'),expected:{out:fixed('3/1','MAD','ESTIMATED')}},
 {name:'explicit zero',p:two('0','0'),expected:{out:fixed('0/1')}},
];
positives[3].p.inputs[0].certainty='ESTIMATED';
{const p=make();input(p,'a','-1.005','MAD');op(p,'out','ROUND2',['a']);p.outputs=['out'];positives.push({name:'negative half-up',p,expected:{out:fixed('-101/100')}})}
{const p=make();input(p,'a','2','MAD');input(p,'b','3','MAD');op(p,'out','ADD',['mid','b']);op(p,'mid','ADD',['a','b']);p.outputs=['out'];positives.push({name:'unordered DAG same stage',p,expected:{out:fixed('8/1')}})}
const summary={scope:'screen-only; no admission score',node:process.version,fixtureSha256:createHash('sha256').update(fixtureBytes).digest('hex'),fixtures:fixtures.length,positive:positives.length,negative:negative.length,results:{},stageLimitation:null,performance:{}};
const failures=[];
function check(name,f){try{f()}catch(e){failures.push({name,error:String(e)})}}
for(const [key,fn] of Object.entries(engines)){
 let pass=0;
 for(const f of fixtures){check(key+' '+f.id,()=>{const p=plan(f),before=JSON.stringify(p),r=fn(p);assert.deepEqual(strip(r),f.expected);assert.deepEqual(fn(p),r);assert.equal(JSON.stringify(p),before);if(f.family==='allocation')assert.equal(r.sum.value,f.expected.sum.value);pass++})}
 for(const f of positives)check(key+' '+f.name,()=>{assert.deepEqual(strip(fn(f.p)),f.expected);pass++})
 for(const f of negative)check(key+' '+f.name,()=>{assert.throws(()=>fn(f.p),e=>e.message===f.code);pass++})
 summary.results[key]={pass,expected:fixtures.length+positives.length+negative.length}
}
// Explicit cross-stage composition probe. C rejects backward stage edges, so no full admission.
{const p=make();input(p,'a','1','MAD');op(p,'later','ADD',['a','a'],'cash');op(p,'earlier','ADD',['later','a'],'purchase');p.outputs=['earlier'];check('A/B cross-stage',()=>{assert.deepEqual(engines.A(p),engines.B(p));assert.equal(engines.A(p).earlier.value,'3/1')});check('C stage limitation',()=>assert.throws(()=>engines.C(p),e=>e.message==='STAGE_ORDER'));summary.stageLimitation='C rejects backward stage dependency; A/B support it. Not a critical numerical error; composition gap to resolve for universal product.'}
for(const f of fixtures.slice(0,20))check('cross '+f.id,()=>{const p=plan(f);assert.deepEqual(engines.A(p),engines.B(p));assert.deepEqual(engines.A(p),engines.C(p))});
function workload(n){const p=make();input(p,'seed','0.01','MAD');let prev='seed';for(let i=0;i<n;i++){const id='n'+i;op(p,id,'ADD',[prev,'seed']);prev=id}p.outputs=[prev];return p}
const percentile=(arr,q)=>[...arr].sort((a,b)=>a-b)[Math.ceil(arr.length*q)-1];
for(const n of [20,100,500]){
 const p=workload(n),keys=Object.keys(engines),samples=Object.fromEntries(keys.map(k=>[k,[]]));
 for(let i=0;i<5;i++)for(const k of keys)engines[k](p);
 for(let i=0;i<25;i++)for(let j=0;j<keys.length;j++){const k=keys[(i+j)%keys.length],t=performance.now();engines[k](p);samples[k].push(performance.now()-t)}
 summary.performance[n]=Object.fromEntries(keys.map(k=>[k,{p50ms:percentile(samples[k],0.5),p95ms:percentile(samples[k],0.95),maxms:Math.max(...samples[k])}]));
 if(n===500)for(const k of keys)check(k+' screen budget',()=>assert(summary.performance[n][k].p95ms<=100,'p95 >100ms'));
}
summary.heapUsedBytes=process.memoryUsage().heapUsed;summary.failures=failures;
fs.writeFileSync(new URL('./screen-report.json',import.meta.url),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary,null,2));if(failures.length)process.exitCode=1;else console.log('SC_L03_SCREEN_PASS_NO_ADMISSION');
