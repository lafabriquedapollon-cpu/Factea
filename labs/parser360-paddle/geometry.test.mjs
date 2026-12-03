import assert from 'node:assert/strict';import {boxesFromMap,groupRows,mergeNearby,assess} from './geometry.mjs';
const m=new Float32Array(80*40);for(let y=5;y<13;y++)for(let x=8;x<21;x++)m[y*80+x]=0.9;for(let y=22;y<30;y++)for(let x=43;x<60;x++)m[y*80+x]=0.9;
const b=boxesFromMap(m,80,40);assert.equal(b.length,2);assert.equal(groupRows(b).length,2);assert.equal(mergeNearby(b).length,2);assert.equal(boxesFromMap(new Float32Array(10),10,1).length,0);assert.throws(()=>boxesFromMap(Float32Array.of(NaN),1,1));
const rows=[['ARTICLE','QTE','PU','HT'],['TABLE','2','100.00','200.00'],['HT','200.00'],['TVA','40.00'],['TTC','240.00']];
assert.equal(assess(rows).status,'REVIEW_CANDIDATE');assert.equal(assess([...rows.slice(0,-1),['TTC','241.00']]).status,'REVIEW_REQUIRED');assert.equal(assess(rows.slice(0,-1)).status,'REVIEW_REQUIRED');assert.equal(assess([]).status,'REVIEW_REQUIRED');console.log('P360_GEOMETRY_UNIT 9/9');
