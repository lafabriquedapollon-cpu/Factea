// Experimental orchestration screen, NOT product runtime.
const fail=(code)=>{throw new Error(code)};
const need=(ok,code)=>{if(!ok)fail(code)};
const abs=x=>x<0n?-x:x;
function gcd(a,b){a=abs(a);b=abs(b);while(b){[a,b]=[b,a%b]}return a||1n}
function rat(n,d=1n){need(d!==0n,'DIV_ZERO');if(d<0n){n=-n;d=-d}const g=gcd(n,d);n/=g;d/=g;need(abs(n).toString().length<=128&&d.toString().length<=128,'OVERFLOW');return {n,d}}
function dec(s){need(typeof s==='string'&&/^-?(?:0|[1-9]\d{0,23})(?:\.\d{1,12})?$/.test(s),'DECIMAL');const neg=s.startsWith('-');const [a,b='']=s.replace(/^-/,'').split('.');return rat(BigInt(a+b)*(neg?-1n:1n),10n**BigInt(b.length))}
const add=(a,b)=>rat(a.n*b.d+b.n*a.d,a.d*b.d), sub=(a,b)=>rat(a.n*b.d-b.n*a.d,a.d*b.d), mul=(a,b)=>rat(a.n*b.n,a.d*b.d), div=(a,b)=>rat(a.n*b.d,a.d*b.n);
const zero=rat(0n);
const cmp=(a,b)=>{const z=a.n*b.d-b.n*a.d;return z<0n?-1:z>0n?1:0};
const BASE=['MAD','USD','kg','item','h'];
const un=(s)=>{need(typeof s==='string'&&s.length<=40,'UNIT');const a=Array(BASE.length).fill(0);if(s==='1')return a;need(/^(MAD|USD|kg|item|h)(?:[*/](?:MAD|USD|kg|item|h))*$/.test(s),'UNIT');let sign=1;for(const t of s.split(/([*/])/)){if(t==='*')sign=1;else if(t==='/')sign=-1;else a[BASE.indexOf(t)]+=sign}return a};
const eq=(a,b)=>a.every((x,i)=>x===b[i]);
function unitText(u){const pos=[],neg=[];for(let i=0;i<u.length;i++){for(let n=0;n<u[i];n++)pos.push(BASE[i]);for(let n=0;n< -u[i];n++)neg.push(BASE[i]);}return (pos.join('*')||'1')+(neg.length?'/'+neg.join('/'):'')}
const idok=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const STAGES=['purchase','tender','transform','pricing','cash','custom'];
const OPS={ADD:[2,2],SUB:[2,2],MUL:[2,2],DIV:[2,2],SUM_COST:[1,32],ROUND2:[1,1],ALLOC:[2,33]};
const validOp=x=>typeof x==='string'&&Object.hasOwn(OPS,x);
function fields(x,allowed){need(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>allowed.includes(k)),'SCHEMA')}
function prepare(p){
 fields(p,['inputs','nodes','outputs']);need(Array.isArray(p.inputs)&&Array.isArray(p.nodes)&&Array.isArray(p.outputs)&&p.inputs.length+p.nodes.length<=1024&&p.inputs.length>0&&p.outputs.length>0&&p.outputs.length<=64,'SCHEMA');
 const inputs=new Map(),nodes=new Map(),sources=new Set();
 for(const x of p.inputs){fields(x,['id','value','unit','source','certainty']);need(idok(x.id)&&!inputs.has(x.id),'DUP_ID');const u=un(x.unit);need(['CONFIRMED','ESTIMATED','UNKNOWN'].includes(x.certainty),'CERTAINTY');need((x.value===null)===(x.certainty==='UNKNOWN'),'CERTAINTY');const sourcesHere=[];if(x.source!==undefined){need(idok(x.source)&&!sources.has(x.source),'DUP_SOURCE');sources.add(x.source);sourcesHere.push(x.source)}inputs.set(x.id,{u,v:x.value===null?null:dec(x.value),sources:sourcesHere,certainty:x.certainty})}
 for(const n of p.nodes){fields(n,['id','op','args','stage','slot']);need(idok(n.id)&&!inputs.has(n.id)&&!nodes.has(n.id),'DUP_ID');need(validOp(n.op),'OP');need(STAGES.includes(n.stage),'STAGE');need(Array.isArray(n.args)&&n.args.length>=OPS[n.op][0]&&n.args.length<=OPS[n.op][1]&&n.args.every(idok),'ARITY');if(n.op==='ALLOC'){need(Number.isSafeInteger(n.slot)&&n.slot>=0&&n.slot<n.args.length-1,'ALLOC_SLOT')}else need(n.slot===undefined,'SCHEMA');nodes.set(n.id,n)}
 const has=id=>inputs.has(id)||nodes.has(id);for(const n of nodes.values())need(n.args.every(has),'MISSING_REF');need(p.outputs.every(id=>idok(id)&&has(id))&&new Set(p.outputs).size===p.outputs.length,'OUTPUT');return {inputs,nodes,outputs:p.outputs};
}
function sameUnits(v){need(v.every(x=>eq(x.u,v[0].u)),'UNIT_MISMATCH')}
function merged(v,check=false){const s=new Set();for(const x of v)for(const id of x.sources){need(!check||!s.has(id),'DOUBLE_COUNT');s.add(id)}return [...s].sort()}
function round2(v){const n=v.n*100n,d=v.d;const a=abs(n);return rat((n<0n?-1n:1n)*((2n*a+d)/(2n*d)),100n)}
function allocation(total,weights,slot){
 need(eq(total.u,un('MAD')),'ALLOC_UNIT');sameUnits(weights);
 const sum=weights.reduce((a,w)=>add(a,w.v),zero);need(cmp(total.v,zero)>=0&&weights.every(w=>cmp(w.v,zero)>=0)&&cmp(sum,zero)>0,'ALLOC_WEIGHTS');const cents=mul(total.v,rat(100n));need(cents.d===1n,'ALLOC_CENTS');
 const raw=weights.map((w,i)=>{const q=div(mul(cents,w.v),sum);return {i,base:q.n/q.d,rem:rat(q.n%q.d,q.d)}});
 let left=cents.n-raw.reduce((a,x)=>a+x.base,0n);
 const ordered=[...raw].sort((a,b)=>cmp(b.rem,a.rem)||a.i-b.i);
 for(const x of ordered){if(left<=0n)break;x.base++;left--}
 need(left===0n,'ALLOC_CONSERVATION');return rat(raw[slot].base,100n);
}
function execute(n,vals){
 let u=vals[0].u;
 if(['ADD','SUB','SUM_COST'].includes(n.op))sameUnits(vals);
 if(n.op==='SUM_COST')need(eq(u,un('MAD')),'COST_UNIT');
 if(n.op==='MUL'||n.op==='DIV')u=u.map((a,i)=>a+(n.op==='MUL'?1:-1)*vals[1].u[i]);
 if(n.op==='ALLOC'){need(eq(u,un('MAD')),'ALLOC_UNIT');sameUnits(vals.slice(1));}
 need(u.every(x=>Math.abs(x)<=8),'UNIT_OVERFLOW');
 const sources=merged(vals,n.op==='SUM_COST'),certainty=vals.some(x=>x.certainty==='UNKNOWN')?'UNKNOWN':vals.some(x=>x.certainty==='ESTIMATED')?'ESTIMATED':'CONFIRMED';
 if(n.op==='DIV'&&vals[1].v!==null)need(vals[1].v.n!==0n,'DIV_ZERO');
 if(certainty==='UNKNOWN')return {u,v:null,sources,certainty};
 const vs=vals.map(x=>x.v);let v;
 switch(n.op){
 case 'ADD':v=add(vs[0],vs[1]);break;
 case 'SUB':v=sub(vs[0],vs[1]);break;
 case 'MUL':v=mul(vs[0],vs[1]);break;
 case 'DIV':v=div(vs[0],vs[1]);break;
 case 'SUM_COST':v=vs.reduce(add,zero);break;
 case 'ROUND2':v=round2(vs[0]);break;
 case 'ALLOC':v=allocation(vals[0],vals.slice(1),n.slot);break;
 default:fail('OP');
 }
 return {u,v,sources,certainty};
}
function serialize(m,outputs){return Object.fromEntries(outputs.map(id=>{const x=m.get(id);need(x,'OUTPUT');return [id,{value:x.v===null?null:x.v.n.toString()+'/'+x.v.d.toString(),unit:unitText(x.u),certainty:x.certainty,sources:x.sources}]}))}
export function dag(p){
 const {inputs,nodes,outputs}=prepare(p),cache=new Map(inputs),active=new Set();
 function get(id){if(cache.has(id))return cache.get(id);need(!active.has(id),'CYCLE');active.add(id);const n=nodes.get(id);const x=execute(n,n.args.map(get));active.delete(id);cache.set(id,x);return x}
 for(const id of nodes.keys())get(id);return serialize(cache,outputs)
}
// Spreadsheet adapter: safe cell identifiers, formula grammar, explicit reference grid; no eval.
export function sheet(p){
 const {inputs,nodes,outputs}=prepare(p),all=[...inputs.keys(),...nodes.keys()],cells=new Map(all.map((id,i)=>[id,'C'+(i+1)])),grid=new Map([...inputs].map(([id,v])=>[cells.get(id),v]));
 const formulas=[...nodes].map(([id,n])=>({id,cell:cells.get(id),text:'='+n.op+'('+n.args.map(a=>cells.get(a)).join(',')+')',slot:n.slot,stage:n.stage}));
 let pending=formulas.map(f=>{const m=/^=([A-Z0-9_]+)\((C[1-9]\d*(?:,C[1-9]\d*)*)\)$/.exec(f.text);need(m&&validOp(m[1]),'FORMULA');return {...f,op:m[1],refs:m[2].split(',')}})
 while(pending.length){let next=[];for(const f of pending){if(f.refs.every(r=>grid.has(r)))grid.set(f.cell,execute({op:f.op,slot:f.slot},f.refs.map(r=>grid.get(r))));else next.push(f)}need(next.length<pending.length,'CYCLE');pending=next}
 return serialize(new Map(all.map(id=>[id,grid.get(cells.get(id))])),outputs)
}
// Explicit domain-stage registry and ordered pipeline; backward stage dependencies are unsupported.
const stageOps={purchase:new Set(['ADD','SUB','MUL','SUM_COST','ROUND2','ALLOC']),tender:new Set(['ADD','SUB','MUL','SUM_COST','ROUND2','ALLOC']),transform:new Set(['ADD','SUB','MUL','DIV','SUM_COST','ROUND2','ALLOC']),pricing:new Set(['ADD','SUB','MUL','DIV','ROUND2']),cash:new Set(['ADD','SUB','MUL','SUM_COST','ROUND2']),custom:new Set(['ADD','SUB','MUL','DIV','SUM_COST','ROUND2','ALLOC'])};
export function staged(p){
 const {inputs,nodes,outputs}=prepare(p),state=new Map(inputs);
 for(const n of nodes.values()){need(stageOps[n.stage].has(n.op),'STAGE_OP');for(const r of n.args){const other=nodes.get(r);if(other)need(STAGES.indexOf(other.stage)<=STAGES.indexOf(n.stage),'STAGE_ORDER')}}
 for(const stage of STAGES){let pending=[...nodes.values()].filter(n=>n.stage===stage);while(pending.length){const next=[];for(const n of pending){if(n.args.every(a=>state.has(a)))state.set(n.id,execute(n,n.args.map(a=>state.get(a))));else next.push(n)}need(next.length<pending.length,'CYCLE');pending=next}}
 return serialize(state,outputs)
}
export const engines={A:dag,B:sheet,C:staged};
