import fs from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {runAuthority} from './authority-tests.mjs';
import {checkExtra} from './admission-extra.mjs';
import {engines} from './engine.mjs';
const read=n=>JSON.parse(fs.readFileSync(new URL('./'+n,import.meta.url),'utf8'));
const af=fs.readFileSync(new URL('./authority.generated.json',import.meta.url));const authority=runAuthority(JSON.parse(af));
const req=createRequire(process.env.SC_NUMERIC_REQUIRE),Big=req('big.js'),Decimal=req('decimal.js').clone({precision:80,rounding:4});
Big.strict=true;Big.DP=80;Big.RM=Big.roundHalfUp;
const I=(id,value)=>({id,value,unit:'1',certainty:'CONFIRMED'}),N=(id,op,args)=>({id,op,args,stage:'custom'});
function asCents(value){const [a,b]=value.split('/').map(BigInt);if(a*100n%b)throw Error('numeric not rounded');return String(a*100n/b)}
const scores={native:0,big:0,decimal:0};const errors=[];
for(const f of read('numeric.generated.json')){
 const p={inputs:[I('a',f.a),I('b',f.b),I('c',f.c)],nodes:[N('q','DIV',['a','b']),N('v','MUL',['q','c']),N('out','ROUND2',['v'])],outputs:['out']};
 const values={native:asCents(engines.A(p).out.value),big:new Big(f.a).div(f.b).times(f.c).times('100').round(0,Big.roundHalfUp).toFixed(0),decimal:new Decimal(f.a).div(f.b).times(f.c).times('100').toDecimalPlaces(0,Decimal.ROUND_HALF_UP).toFixed(0)};
 for(const [k,v] of Object.entries(values)){if(v===f.cents)scores[k]++;else errors.push({case:f.id,k,expected:f.cents,actual:v})}
}
const p={inputs:[I('one','1'),I('scale','1000000000000'),I('half','1.005')],nodes:[],outputs:['out']};let prev='one';for(let i=0;i<8;i++){const k='den'+i;p.nodes.push(N(k,'MUL',[prev,'scale']));prev=k}p.nodes.push(N('tiny','DIV',['one',prev]),N('below','SUB',['half','tiny']),N('out','ROUND2',['below']));
let bden=new Big('1'),dden=new Decimal('1');for(let i=0;i<8;i++){bden=bden.times('1000000000000');dden=dden.times('1000000000000')}
const boundary={expected:'100',native:asCents(engines.A(p).out.value),big:new Big('1.005').minus(new Big('1').div(bden)).times('100').round(0,Big.roundHalfUp).toFixed(0),decimal:new Decimal('1.005').minus(new Decimal('1').div(dden)).times('100').toDecimalPlaces(0,Decimal.ROUND_HALF_UP).toFixed(0)};
if(scores.native!==100||boundary.native!==boundary.expected)throw Error('native numerical oracle failure');
console.log(JSON.stringify({scope:'SC-L03 admission evidence, not production certification',authorityFixtureSha256:createHash('sha256').update(af).digest('hex'),authority,extra:checkExtra(JSON.parse(af),read('numeric.generated.json')),numeric:{scores,errors,boundary,configuration:'big.js DP80 half-up; decimal.js precision80 half-up; native bounded exact fractions',versions:{big:req('big.js/package.json').version,decimal:req('decimal.js/package.json').version}}},null,2));
console.log('SC_AUTHORITY_CORE_PASS');
