import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {d,idsFromSpans,time,writeRows} from './shared.mjs';
const require=createRequire(import.meta.url);const mod=await import('gliner');const Gliner=mod.Gliner??mod.default?.Gliner??mod.default;assert.equal(typeof Gliner,'function');
const pack=path.resolve('models/knowledgator/gliner-x-small');const manifest=JSON.parse(fs.readFileSync(pack+'/manifest.json','utf8'));assert.equal(manifest.revision,'a7fea2859812d3ac15f60546b34b2b954bb90447');
const {createHash}=await import('node:crypto');
for(const [f,v] of Object.entries(manifest.files)){assert(!f.includes('..'));const h=createHash('sha256');for await(const b of fs.createReadStream(pack+'/'+f))h.update(b);assert.equal(h.digest('hex'),v.sha256)}
const g=new Gliner({tokenizerPath:pack,onnxSettings:{modelPath:new Uint8Array(fs.readFileSync(pack+'/onnx/model_quantized.onnx')),executionProvider:'cpu',multiThread:false,maxThreads:2,fetchBinary:false},transformersSettings:{allowLocalModels:true,allowRemoteModels:false,useBrowserCache:false,useFSCache:false},maxWidth:12,modelType:'gliner'});
await g.initialize();const rows=[];
for(const c of d.cases){const {value:r,ms}=await time(()=>g.inference({texts:[c.message],entities:['furniture product','quantity','material','price','reference number','dimension'],flatNer:true,threshold:0.5,multiLabel:false}));const spans=Array.isArray(r[0])?r[0]:r;assert(Array.isArray(spans));rows.push({id:c.id,mentions:idsFromSpans(spans.filter(x=>x.label==='furniture product').map(x=>x.spanText)),spans,latency_ms:ms})}
writeRows(process.argv[2],rows);console.log('GLINER_MENTION_SMOKE',rows.length)
