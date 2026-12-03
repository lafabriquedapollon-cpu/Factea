import * as ort from 'onnxruntime-web/wasm';
import {readFileSync} from 'node:fs';
import {decodeCTC} from './ctc.mjs';
import {boxesFromMap,mergeNearby,groupRows,assess} from './geometry.mjs';
// Standalone Node diagnostic: same models, CTC and geometry, different raster backend.
// Input is an RGB byte file prepared locally by the operator, no image is uploaded.
const [file,ws,hs]=process.argv.slice(2),width=Number(ws),height=Number(hs);
if(!file||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<32||height<32||width*height>1200000)throw Error('input bounds');
const pixels=readFileSync(file);if(pixels.length!==width*height*3)throw Error('RGB length mismatch');
const root=new URL('./',import.meta.url);
const asset=p=>readFileSync(new URL(p,root));
const alphabet=JSON.parse(asset('models/alphabet.json'));if(alphabet.length!==18710||alphabet[0]!==''||alphabet.at(-1)!==' ')throw Error('alphabet mismatch');
ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
// Node default runtime module resolution; no remote model URLs.
globalThis.fetch=async()=>{throw Error('network fetch prohibited in offline diagnostic');};
function rgb(x,y,c){return pixels[(y*width+x)*3+2-c];}
function sample(x,y,c,x0,y0,x1,y1){
 x=Math.max(x0,Math.min(x1-1,x));y=Math.max(y0,Math.min(y1-1,y));
 const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b,aa=Math.min(x1-1,a+1),bb=Math.min(y1-1,b+1);
 return Math.round((rgb(a,b,c)*(1-u)+rgb(aa,b,c)*u)*(1-v)+(rgb(a,bb,c)*(1-u)+rgb(aa,bb,c)*u)*v);
}
const det=await ort.InferenceSession.create(asset('models/det.onnx'),{executionProviders:['wasm']});
const rec=await ort.InferenceSession.create(asset('models/rec.onnx'),{executionProviders:['wasm']});
try{
 const W=Math.ceil(width/32)*32,H=Math.ceil(height/32)*32;
 if(W*H>1200000)throw Error('map bounds');
 const buf=new Float32Array(3*W*H),mean=[.485,.456,.406],std=[.229,.224,.225],start=performance.now();
 for(let c=0;c<3;c++)for(let y=0;y<H;y++)for(let x=0;x<W;x++)buf[c*W*H+y*W+x]=(sample((x+.5)*width/W-.5,(y+.5)*height/H-.5,c,0,0,width,height)/255-mean[c])/std[c];
 const out=await det.run({[det.inputNames[0]]:new ort.Tensor('float32',buf,[1,3,H,W])}),t=out[det.outputNames[0]];
 if(t.dims.join(',')!==[1,1,H,W].join(','))throw Error('det shape');
 const raw=boxesFromMap(t.data,W,H),boxes=mergeNearby(raw).map(b=>({...b,x0:Math.floor(b.x0*width/W),x1:Math.ceil(b.x1*width/W),y0:Math.floor(b.y0*height/H),y1:Math.ceil(b.y1*height/H)}));
 const cells=[];
 for(const b of boxes){
  const ch=b.y1-b.y0,cw=b.x1-b.x0,h=48,rw=Math.ceil(h*cw/ch),w=Math.max(320,Math.ceil(rw/8)*8);
  if(rw<1||w>1024){cells.push({...b,text:'',abstain:'crop outside bounds'});continue;}
  const data=new Float32Array(3*h*w);
  for(let c=0;c<3;c++)for(let y=0;y<h;y++)for(let x=0;x<rw;x++)data[c*h*w+y*w+x]=sample(b.x0+(x+.5)*cw/rw-.5,b.y0+(y+.5)*ch/h-.5,c,b.x0,b.y0,b.x1,b.y1)/127.5-1;
  const o=await rec.run({[rec.inputNames[0]]:new ort.Tensor('float32',data,[1,3,h,w])}),z=o[rec.outputNames[0]];
  cells.push({...b,...decodeCTC(z.data,z.dims,alphabet)});
 }
 const rows=groupRows(cells).map(r=>r.map(c=>c.text));
 console.log(JSON.stringify({runtime:process.version,width,height,cells,rows,assessment:assess(rows),elapsedMs:performance.now()-start}));
}finally{await rec.release();await det.release();}
