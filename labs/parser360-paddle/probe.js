import * as ort from 'onnxruntime-web/wasm';
import {decodeCTC} from './ctc.mjs';
const violations=[];
document.addEventListener('securitypolicyviolation',e=>violations.push({blocked:e.blockedURI,directive:e.violatedDirective}));
ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=location.origin+'/ort/';
let session,alphabet;
window.initRec=async()=>{
 const start=performance.now();
 alphabet=await (await fetch('/models/alphabet.json')).json();
 if(alphabet.length!==18710||alphabet[0]!==''||alphabet.at(-1)!==' ')throw Error('alphabet mismatch');
 session=await ort.InferenceSession.create('/models/rec.onnx',{executionProviders:['wasm']});
 return {loadMs:performance.now()-start,inputs:session.inputMetadata,outputs:session.outputMetadata};
};
window.recognize=async png=>{
 const bytes=Uint8Array.from(atob(png.split(',')[1]),c=>c.charCodeAt(0));
 const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
 const H=48,resized=Math.ceil(H*img.width/img.height),W=Math.max(320,Math.ceil(resized/8)*8);
 if(resized<1||W>1024)throw Error('crop outside bounded aspect ratio');
 const cv=document.createElement('canvas');cv.width=resized;cv.height=H;
 const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.fillStyle='white';ctx.fillRect(0,0,resized,H);ctx.drawImage(img,0,0,resized,H);img.close();
 const rgba=ctx.getImageData(0,0,resized,H).data,buf=new Float32Array(3*H*W);
 for(let y=0;y<H;y++)for(let x=0;x<resized;x++)for(let c=0;c<3;c++)buf[c*H*W+y*W+x]=rgba[(y*resized+x)*4+2-c]/127.5-1;
 const start=performance.now();
 const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',buf,[1,3,H,W])});
 const t=out[session.outputNames[0]], decoded=decodeCTC(t.data,t.dims,alphabet);
 return {...decoded,runMs:performance.now()-start,shape:[1,3,H,W],outShape:t.dims};
};
window.finishRec=async()=>{await session?.release();return violations;};
document.getElementById('result').textContent='READY';
