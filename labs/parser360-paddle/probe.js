const result=document.getElementById('result');
const violations=[];
document.addEventListener('securitypolicyviolation',e=>violations.push({blocked:e.blockedURI,directive:e.violatedDirective}));
const mode=new URL(location.href).searchParams.get('mode');
// Minimal ONNX Identity graph, IR v8, opset 13, float32[1].
const utf=s=>Array.from(new TextEncoder().encode(s));
const bytes=(n,v)=>[(n<<3)|2,v.length,...v];
const num=(n,v)=>[n<<3,v];
const str=(n,v)=>bytes(n,utf(v));
const value=n=>[...str(1,n),...bytes(2,bytes(1,[...num(1,1),...bytes(2,bytes(1,num(1,1)))]))];
const graph=[...bytes(1,[...str(1,'X'),...str(2,'Y'),...str(4,'Identity')]),...str(2,'identity'),...bytes(11,value('X')),...bytes(12,value('Y'))];
const model=Uint8Array.from([...num(1,8),...bytes(7,graph),...bytes(8,num(2,13))]);
let report={mode,status:'FAIL'};
try {
 if(mode==='ort'){
  const ort=await import('onnxruntime-web/wasm');
  ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=location.origin+'/ort/';
  const session=await ort.InferenceSession.create(model,{executionProviders:['wasm']});
  const out=await session.run({X:new ort.Tensor('float32',Float32Array.of(17),[1])});
  if(out.Y?.data?.[0]!==17)throw Error('identity mismatch');
  await session.release();report={mode,status:'PASS',identity:17};
 }else if(mode==='opencv'){
  const mod=await import('@techstark/opencv-js');
  const cv=await mod.default;
  if(typeof cv?.Mat!=='function')throw Error('OpenCV Mat unavailable');
  const mat=new cv.Mat();mat.delete();report={mode,status:'PASS'};
 }else if(mode==='sdk'){
  const sdk=await import('@paddleocr/paddleocr-js');
  if(typeof sdk.PaddleOCR?.create!=='function')throw Error('SDK export unavailable');
  report={mode,status:'PASS',scope:'import only'};
 }else throw Error('unknown probe');
}catch(e){report.error=String(e);report.stack=String(e.stack||'').slice(0,3000);}
await new Promise(r=>setTimeout(r,100));
result.textContent=JSON.stringify({...report,violations});
