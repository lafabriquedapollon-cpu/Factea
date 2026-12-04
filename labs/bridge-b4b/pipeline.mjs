import fs from 'node:fs';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {analyzeBridgeMessage} from '../../src/domain/bridge.ts';
import {assistantNorm} from '../../src/domain/smartAssistant.ts';
const d=JSON.parse(fs.readFileSync('engine-inputs.json','utf8'));
const catalog=d.catalog.map(({id,designation,unit})=>({id,designation,unit}));
const lookup=new Map(d.catalog.map(p=>[p.id,p]));
const normDigits=s=>s.replace(/[\u0660-\u0669\u06f0-\u06f9]/g,c=>String(c.charCodeAt(0)&15));
const escape=s=>s.replace(/[$.*+?^{}()|[\]\\]/g,'\\$&');
const aliasNorm=s=>assistantNorm(normDigits(s));
const pattern=s=>new RegExp('(^|[^\\p{L}\\p{N}])('+escape(aliasNorm(s))+')(?=$|[^\\p{L}\\p{N}])','gu');
const unsafe=/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u;
const noProposal=/(?:^|[^\p{L}\p{N}])(?:pas|ne|annul\p{L}*|refus\p{L}*|finalement|correction|entre|environ|minimum|maximum|ou|ref|reference|code|hauteur|largeur|dimension\p{L}*|remise|acompte|solde|eur|usd|dollar\p{L}*|autres?|different\p{L}*|bla|machi|machy|wla|ma bghit|ما|لا|بلا)(?=$|[^\p{L}\p{N}])/u;
const blank=()=>({product:null,quantity:null,quoted_amount:null,unit_price_ht:null,attributes:[],abstain:true});
function projection(r){
 if(!r.ok)return blank();
 const product=r.matchCount===1?r.candidates[0].articleId:null;
 return {product:product&&r.quantity!==null?product:null,quantity:r.quantity,quoted_amount:r.literal?.quotedAmount??null,unit_price_ht:r.unitPriceHT,attributes:[],abstain:!product||r.quantity===null};
}
function candidates(raw,ids,numbers){
 if(typeof raw!=='string'||raw.length>2000||unsafe.test(raw)||ids.length!==1||!lookup.has(ids[0]))return blank();
 const normalized=aliasNorm(raw);
 if(noProposal.test(normalized)||/[<>@=%]/u.test(normalized)||/\d\s*(?:x|×|[-–—/])\s*\d/u.test(normalized)||/\d[\s\u00a0\u202f]+\d/u.test(normalized))return blank();
 const matches=[];
 for(const p of d.catalog)for(const a of p.aliases)for(const m of normalized.matchAll(pattern(a))){
  const start=m.index+m[1].length;
  matches.push({id:p.id,start,end:start+m[2].length});
 }
 matches.sort((a,b)=>(b.end-b.start)-(a.end-a.start)||a.start-b.start||a.id.localeCompare(b.id));
 const spans=[];
 for(const m of matches){
  const overlap=spans.filter(x=>m.start<x.end&&x.start<m.end);
  if(overlap.some(x=>x.start===m.start&&x.end===m.end&&x.id!==m.id))return blank();
  if(!overlap.length)spans.push(m);
 }
 if(spans.length!==1||spans[0].id!==ids[0])return blank();
 const span=spans[0],p=lookup.get(span.id);
 const canonical=normalized.slice(0,span.start)+assistantNorm(p.designation)+normalized.slice(span.end);
 const r=projection(analyzeBridgeMessage(canonical,catalog));
 // Recognizer checks literal numeric value presence, never assigns the role.
 const vals=new Set(numbers.filter(x=>x.value!==null&&x.value!==undefined&&String(x.value).trim()!=='').map(x=>Number(x.value)).filter(Number.isFinite));
 for(const key of ['quantity','quoted_amount','unit_price_ht'])if(r[key]!==null&&!vals.has(r[key]))r[key]=null;
 if(r.quantity===null){r.product=null;r.unit_price_ht=null;r.abstain=true;}
 return r;
}
assert.equal(normDigits('١٢٣ ۴۵۶ ch7al'),'123 456 ch7al');
const n=v=>[{value:String(v)}];
assert.equal(candidates('20 korsi',['chair'],n(20)).quantity,20);
assert.equal(candidates('٢٠ كراسي',['chair'],n(20)).quantity,20);
assert.equal(candidates('20 korsi',['chair'],[]).quantity,null);
for(const msg of ['pas 20 korsi','20 korsi et 4 tables','code 20 korsi','20 korsi remise 5%','20 korsi à 300 EUR','20 korsi\n3 tables','20 korsi\u202e'])assert.deepEqual(candidates(msg,['chair'],n(20)),blank(),msg);
assert.equal(candidates('20 korsi à 350 DH TTC / pièce',['chair'],[...n(20),...n(350)]).unit_price_ht,null);
assert.equal(candidates('20 korsi à 350 DH HT / pièce',['chair'],[...n(20),...n(350)]).unit_price_ht,350);
const proof=process.argv[2];
const load=(file,key)=>{const rows=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(rows.length,d.cases.length);const map=new Map(rows.map(r=>[r.id,r]));assert.equal(map.size,d.cases.length);for(const c of d.cases)assert(map.has(c.id));for(const r of rows)assert(Array.isArray(r[key]));return map;};
const numeric=load(proof+'/numbers/numbers.json','numbers');
const engines={hassil:load(proof+'/hassil/rows.json','mentions'),nlpjs:load(proof+'/nlpjs/rows.json','mentions')};
for(const name of ['factea','hassil','nlpjs']){
 const out=[];
 for(const c of d.cases){
  const t=performance.now();
  const engine=name==='factea'?null:engines[name].get(c.id);
  const num=numeric.get(c.id);
  const rawResult=name==='factea'?analyzeBridgeMessage(c.message,catalog):null;
  const result=name==='factea'?projection(rawResult):candidates(c.message,engine.mentions,num.numbers);
  const guardMs=performance.now()-t;
  out.push({id:c.id,prediction:result,mentions:name==='factea'?(rawResult.ok?rawResult.candidates.map(x=>x.articleId):[]):engine.mentions,guard_ms:guardMs,component_ms:engine?.latency_ms??0,numeric_ms:engine?num.latency_ms:0,estimated_cpu_sum_ms:guardMs+(engine?engine.latency_ms+num.latency_ms:0)});
 }
 fs.writeFileSync(proof+'/'+name+'-predictions.json',JSON.stringify(out,null,2)+'\n');
 console.log('B4B_PREDICTIONS',name,out.length);
}
