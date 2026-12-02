import assert from 'node:assert/strict';import{correctedWords,estimateSkew}from'./deskew.mjs';
function fixture(slope){return Array.from({length:4},(_,i)=>[20,350,710,1100].map((x,j)=>({line:'row-'+i,x,y:i*55+slope*(x+12),w:24,h:20,text:['Client','25','100','2500'][j]}))).flat()}
for(const slope of [.037,-.082,0]){
 const a=fixture(slope),original=JSON.stringify(a),b=correctedWords(a);assert.equal(JSON.stringify(a),original);assert.deepEqual(b.words.map(x=>x.text),a.map(x=>x.text));assert.equal(b.estimate.applied,slope!==0);
 if(slope!==0){assert(Math.abs(b.estimate.slope-slope)<1e-8);for(let i=0;i<4;i++){const row=b.words.slice(i*4,i*4+4);assert(Math.max(...row.map(w=>w.y))-Math.min(...row.map(w=>w.y))<1e-7)}}
}
assert.equal(estimateSkew(fixture(.05).slice(0,4)).applied,false);
const divergent=fixture(.06).map((w,i)=>({...w,y:w.y+(i>=8?-.12*(w.x+12):0)}));assert.equal(estimateSkew(divergent).applied,false);
console.log('P360_DESKEW_UNIT 5/5');
