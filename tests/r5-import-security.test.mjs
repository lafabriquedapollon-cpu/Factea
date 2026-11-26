import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import{inspectZip,validateArchive,fileKind,checkTables,checkText,LIMITS}from'../src/import/limits.ts';
const fixture=new Uint8Array(fs.readFileSync(new URL('../fixtures/p0b/mixed.xlsx',import.meta.url)));
const clone=()=>new Uint8Array(fixture);
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
function central(b){const v=view(b);for(let i=b.length-22;i>=0;i--)if(v.getUint32(i,true)===0x06054b50)return v.getUint32(i+16,true);throw Error('no central')}
test('real xlsx and docx pass bounded ZIP validation',async()=>{for(const [ext,b]of [['xlsx',fixture],['docx',new Uint8Array(fs.readFileSync(new URL('../fixtures/p0b/mixed.docx',import.meta.url)))]]){fileKind(b,ext);assert(inspectZip(b,ext).length>0);await validateArchive(b,ext)}});
test('fake extension and binary text rejected',()=>{assert.throws(()=>fileKind(new Uint8Array([1,2,3]),'pdf'));assert.throws(()=>fileKind(fixture,'png'));assert.throws(()=>fileKind(new Uint8Array([0,65]),'txt'))});
test('truncated, forged sizes, encrypted archive refused',()=>{assert.throws(()=>inspectZip(fixture.slice(0,-20),'xlsx'));let b=clone(),v=view(b),p=central(b);v.setUint32(p+24,LIMITS.entry+1,true);assert.throws(()=>inspectZip(b,'xlsx'));b=clone();v=view(b);p=central(b);v.setUint16(p+8,v.getUint16(p+8,true)|1,true);assert.throws(()=>inspectZip(b,'xlsx'))});
test('directory traversal and overlapping entries refused',()=>{let b=clone(),v=view(b),p=central(b),local=v.getUint32(p+42,true);b.set([46,46,47],p+46);b.set([46,46,47],local+30);assert.throws(()=>inspectZip(b,'xlsx'));b=clone();v=view(b);p=central(b);const next=p+46+v.getUint16(p+28,true)+v.getUint16(p+30,true)+v.getUint16(p+32,true);v.setUint32(next+42,v.getUint32(p+42,true),true);assert.throws(()=>inspectZip(b,'xlsx'))});
test('text and sparse grid budgets enforced',()=>{assert.throws(()=>checkText('a'.repeat(LIMITS.text+1)));assert.throws(()=>checkTables([[Array(129).fill('a')]]));assert.throws(()=>checkTables(Array(33).fill([])));assert.throws(()=>checkTables([Array(10001).fill(['x'])]));assert.deepEqual(checkTables([[['a','b']]]),[[['a','b']]])});

