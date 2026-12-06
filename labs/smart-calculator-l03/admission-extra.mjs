import {engines} from './engine.mjs';
import {authoritative} from './authority.mjs';
const need=(x,m)=>{if(!x)throw Error(m)};
const I=(id,value)=>({id,value,unit:'1',certainty:'CONFIRMED'}),N=(id,op,args)=>({id,op,args,stage:'custom'});
function cents(value){const [a,b]=value.split('/').map(BigInt);need(a*100n%b===0n,'unrounded');return String(a*100n/b)}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function checkExtra(authorityFixtures,numericFixtures){
 need(numericFixtures.length===100,'numeric corpus size');
 const f=authorityFixtures.find(x=>x.id==='retail-0-0');
 need(f?.expected.totals.economic==='1'&&f.expected.buckets.a.economic==='1','reference fixture');
 const p=structuredClone(f.p),expect=structuredClone(f.expected);
 p.ops.push({kind:'TRANSFER',token:'parta',out:'transferredA',bucket:'b'});
 for(const key of Object.keys(expect.buckets.a)){expect.buckets.b[key]=String(BigInt(expect.buckets.b[key])+BigInt(expect.buckets.a[key]));expect.buckets.a[key]='0'}
 const results={};
 for(const [key,fn] of Object.entries(engines)){
  const transfer=authoritative(key,p,true);
  need(same(transfer,authoritative(key,p,true)),'transfer replay '+key);
  const sorted=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  need(sorted(transfer)===sorted(expect),'transfer independent expected '+key);
  let passed=0;
  for(const f of numericFixtures){
   const plan={inputs:[I('a',f.a),I('b',f.b),I('c',f.c)],nodes:[N('q','DIV',['a','b']),N('v','MUL',['q','c']),N('out','ROUND2',['v'])],outputs:['out']};
   const r=fn(plan);need(cents(r.out.value)===f.cents&&same(r,fn(plan)),'numeric '+key+' '+f.id);passed++;
  }
  const plan={inputs:[I('one','1'),I('scale','1000000000000'),I('half','1.005')],nodes:[],outputs:['out']};let prev='one';for(let i=0;i<8;i++){const k='den'+i;plan.nodes.push(N(k,'MUL',[prev,'scale']));prev=k}plan.nodes.push(N('tiny','DIV',['one',prev]),N('below','SUB',['half','tiny']),N('out','ROUND2',['below']));
  const r=fn(plan);need(cents(r.out.value)==='100'&&same(r,fn(plan)),'numeric boundary '+key);
  results[key]={positiveTransfer:true,numeric:passed,belowHalfCents:cents(r.out.value),replay:true};
 }
 return results;
}
