import assert from 'node:assert/strict';import {mergeRegistry} from './registry.mjs';
function canonical(v){return JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)}
const hash='a'.repeat(64),pdf='b'.repeat(64),docs=[{"id":"d1","type":"FACTURE","status":"FINALIZED","sourceHash":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},{"id":"d2","type":"BL","status":"CANCELLED","sourceHash":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],empty={version:1,entries:[]},a={"id":"copy-a","documentId":"d1","sourceHash":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","pdfHash":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","createdAt":"2026-12-03T11:00:00.000Z","byteLength":1234,"fileName":"F-2026-001-copie-personnalisee.pdf"};
const reg=(...entries)=>({version:1,entries});
const reject=fn=>{try{fn();return false}catch{return true}};
const checks=[["append",()=>mergeRegistry(empty,reg(a),docs).entries.length===1],
["idempotent restore",()=>mergeRegistry(reg(a),reg(a),docs).entries.length===1],
["old backup preserves copies",()=>mergeRegistry(reg(a),empty,docs).entries.length===1],
["union",()=>mergeRegistry(reg(a),reg({...a,id:'copy-b'}),docs).entries.length===2],
["source preserved",()=>{const before=canonical(reg(a));mergeRegistry(reg(a),empty,docs);return canonical(reg(a))===before}],
["cancelled source retains history",()=>mergeRegistry(empty,reg({...a,documentId:'d2'}),docs).entries.length===1],
["conflicting id",()=>reject(()=>mergeRegistry(reg(a),reg({...a,pdfHash:'c'.repeat(64)}),docs))],
["orphan",()=>reject(()=>mergeRegistry(reg(a),empty,[]))],
["source mismatch",()=>reject(()=>mergeRegistry(empty,reg({...a,sourceHash:pdf}),docs))],
["draft source",()=>reject(()=>mergeRegistry(empty,reg(a),[{...docs[0],status:'DRAFT'}]))],
["foreign type",()=>reject(()=>mergeRegistry(empty,reg(a),[{...docs[0],type:'DEVIS'}]))],
["duplicate id",()=>reject(()=>mergeRegistry(empty,reg(a,a),docs))],
["bad digest",()=>reject(()=>mergeRegistry(empty,reg({...a,pdfHash:'x'}),docs))],
["bad date",()=>reject(()=>mergeRegistry(empty,reg({...a,createdAt:'2026-02-30T11:00:00.000Z'}),docs))],
["bad filename",()=>reject(()=>mergeRegistry(empty,reg({...a,fileName:'../../document.pdf'}),docs))],
["excess bytes",()=>reject(()=>mergeRegistry(empty,reg({...a,byteLength:5000001}),docs))],
["total quota",()=>reject(()=>mergeRegistry(empty,reg(...Array.from({length:11},(_,i)=>({...a,id:'a'+i,byteLength:5000000}))),docs))],
["unknown key",()=>reject(()=>mergeRegistry(empty,reg({...a,total:0}),docs))],
["wrong registry version",()=>reject(()=>mergeRegistry({version:2,entries:[]},empty,docs))],
["copy object independent",()=>{const v=mergeRegistry(reg(a),empty,docs);v.entries[0].fileName='changed';return a.fileName!=='changed'}]];
for(const [name,fn] of checks)assert.equal(fn(),true,name);console.log('PRESENTATION_ARCHIVE_METADATA 20/20');
