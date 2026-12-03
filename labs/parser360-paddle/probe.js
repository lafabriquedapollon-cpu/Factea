import * as ort from 'onnxruntime-web/wasm';
const result=document.getElementById('result');
const violations=[];
document.addEventListener('securitypolicyviolation',e=>violations.push({blocked:e.blockedURI,directive:e.violatedDirective}));
const mode=new URL(location.href).searchParams.get('mode');
ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=location.origin+'/ort/';
let report={mode,status:'FAIL'},session;
try{
 if(!['det','rec'].includes(mode))throw Error('unknown model');
 const begin=performance.now();
 session=await ort.InferenceSession.create(location.origin+'/models/'+mode+'.onnx',{executionProviders:['wasm']});
 const loadMs=performance.now()-begin;
 const inputs=session.inputMetadata.map(x=>({name:x.name,type:x.type,shape:x.shape,isTensor:x.isTensor}));
 const outputs=session.outputMetadata.map(x=>({name:x.name,type:x.type,shape:x.shape,isTensor:x.isTensor}));
 report={...report,inputs,outputs,loadMs};
 if(inputs.length!==1||inputs[0].type!=='float32'||inputs[0].shape.length!==4)throw Error('unsupported input contract; inspect metadata');
 const preferred=mode==='det'?[1,3,64,128]:[1,3,48,320];
 const shape=inputs[0].shape.map((x,i)=>typeof x==='number'&&x>0?x:preferred[i]);
 if(shape[0]!==1||shape[1]!==3||shape.some(x=>!Number.isSafeInteger(x)||x<1)||shape.reduce((a,b)=>a*b,1)>6000000)throw Error('unsafe or unsupported shape');
 const tensor=new ort.Tensor('float32',new Float32Array(shape.reduce((a,b)=>a*b,1)),shape);
 report.shape=shape;
 const start=performance.now();
 const out=await session.run({[session.inputNames[0]]:tensor});
 const runMs=performance.now()-start;
 const actual=Object.entries(out).map(([name,t])=>{
  const data=t.data;let finite=0,min=Infinity,max=-Infinity;
  for(const x of data){if(typeof x==='number'&&Number.isFinite(x)){finite++;min=Math.min(min,x);max=Math.max(max,x);}}
  return {name,type:t.type,dims:t.dims,length:data.length,finite,min,max};
 });
 report={...report,runMs,actual};
 if(!actual.length||actual.some(x=>x.length===0||x.finite!==x.length))throw Error('empty or nonfinite output');
 report.status='PASS';
}catch(e){report.error=String(e);report.stack=String(e.stack||'').slice(0,3000);}
finally{try{await session?.release();}catch(e){report.status='FAIL';report.releaseError=String(e);}}
await new Promise(r=>setTimeout(r,100));
result.textContent=JSON.stringify({...report,violations});
