import * as ort from './node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs';
import {readFileSync} from 'node:fs';
import {decodeCTC} from './ctc.mjs';
const root=new URL('./',import.meta.url),asset=p=>readFileSync(new URL(p,root));
ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;globalThis.fetch=async()=>{throw Error('network forbidden');};
const abc=JSON.parse(asset('models/alphabet.json')),session=await ort.InferenceSession.create(asset('models/rec.onnx'),{executionProviders:['wasm']});
try{const cases=JSON.parse(readFileSync(process.argv[2],'utf8'));const results=[];
for(const c of cases){const {w,h,file}=c,p=readFileSync(file);if(p.length!==w*h*3||h!==48||w>1024)throw Error('bad crop');const W=Math.max(320,Math.ceil(w/8)*8),buf=new Float32Array(3*h*W);for(let k=0;k<3;k++)for(let y=0;y<h;y++)for(let x=0;x<w;x++)buf[k*h*W+y*W+x]=p[3*(y*w+x)+2-k]/127.5-1;
const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',buf,[1,3,h,W])}),t=out[session.outputNames[0]];results.push({...c,...decodeCTC(t.data,t.dims,abc)});}
console.log(JSON.stringify(results));}finally{await session.release();}
