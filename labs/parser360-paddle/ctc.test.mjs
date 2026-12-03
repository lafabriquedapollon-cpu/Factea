import assert from 'node:assert/strict';import {decodeCTC} from './ctc.mjs';
const abc=['','1','2',' '];
function decode(ids){const a=new Float32Array(ids.length*abc.length);ids.forEach((id,i)=>a[i*abc.length+id]=1);return decodeCTC(a,[1,ids.length,abc.length],abc).text}
assert.equal(decode([1,1,0,1,2,2,3,3,0,2]),'112 2');
assert.equal(decode([0,0]),'');
assert.equal(decode([1,2,1]),'121');
assert.throws(()=>decodeCTC(Float32Array.of(1,0),[1,1,2],abc));
assert.throws(()=>decodeCTC(Float32Array.of(1,1,0,0),[1,1,4],abc));
assert.throws(()=>decodeCTC(Float32Array.of(NaN,0,0,0),[1,1,4],abc));
console.log('P360_CTC_UNIT 6/6');
