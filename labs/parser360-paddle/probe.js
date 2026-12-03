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

// Detection model only; no supplied cell coordinates, no external requests.
import {boxesFromMap,mergeNearby,groupRows,assess} from './geometry.mjs';
let det;
window.initPage=async()=>{
 const rec=await window.initRec();const start=performance.now();
 det=await ort.InferenceSession.create('/models/det.onnx',{executionProviders:['wasm']});
 return {rec,detLoadMs:performance.now()-start};
};
window.readPage=async png=>{
 const bytes=Uint8Array.from(atob(png.split(',')[1]),c=>c.charCodeAt(0));
 const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
 const width=img.width,height=img.height;
 if(width<32||height<32||width*height>1200000)throw Error('page bounds');
 const cv=document.createElement('canvas');cv.width=width;cv.height=height;
 const g=cv.getContext('2d',{willReadFrequently:true});g.fillStyle='white';g.fillRect(0,0,width,height);g.drawImage(img,0,0);img.close();
 const W=Math.ceil(width/32)*32,H=Math.ceil(height/32)*32;
 const resized=document.createElement('canvas');resized.width=W;resized.height=H;
 const rg=resized.getContext('2d',{willReadFrequently:true});rg.drawImage(cv,0,0,W,H);
 const pix=rg.getImageData(0,0,W,H).data,buf=new Float32Array(3*W*H);
 const mean=[.485,.456,.406],std=[.229,.224,.225];
 for(let i=0;i<W*H;i++)for(let c=0;c<3;c++)buf[c*W*H+i]=(pix[4*i+2-c]/255-mean[c])/std[c];
 const start=performance.now();
 const out=await det.run({[det.inputNames[0]]:new ort.Tensor('float32',buf,[1,3,H,W])});
 const t=out[det.outputNames[0]];if(t.dims.join(',')!==[1,1,H,W].join(','))throw Error('det output shape');
 const raw=boxesFromMap(t.data,W,H),boxes=mergeNearby(raw).map(b=>({...b,x0:Math.floor(b.x0*width/W),x1:Math.ceil(b.x1*width/W),y0:Math.floor(b.y0*height/H),y1:Math.ceil(b.y1*height/H)}));
 const detMs=performance.now()-start;
 const cells=[];
 for(const b of boxes){
  const crop=document.createElement('canvas');crop.width=b.x1-b.x0;crop.height=b.y1-b.y0;
  const cg=crop.getContext('2d');cg.drawImage(cv,b.x0,b.y0,crop.width,crop.height,0,0,crop.width,crop.height);
  const rec=await window.recognize(crop.toDataURL('image/png'));cells.push({...b,...rec});
 }
 // Empty recognized boxes are retained in evidence, never silently fixed.
 const rows=groupRows(cells).map(r=>r.map(c=>c.text));
 return {rawCount:raw.length,cells,rows,assessment:assess(rows),detMs,totalMs:performance.now()-start};
};
window.finishPage=async()=>{await det?.release();return window.finishRec();};

import {planColumns,lineCrops,bindSpatial} from './spatial.mjs';
window.readRuledDesignations=async png=>{
 const base=await window.readPage(png);
 const bytes=Uint8Array.from(atob(png.split(',')[1]),c=>c.charCodeAt(0));
 const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
 const w=image.width,h=image.height,cv=document.createElement('canvas');cv.width=w;cv.height=h;
 const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);image.close();
 const pix=g.getImageData(0,0,w,h).data,gray=Uint8Array.from({length:w*h},(_,i)=>Math.round(.299*pix[4*i]+.587*pix[4*i+1]+.114*pix[4*i+2]));
 const evidence={references:[],descriptions:[]};
 try{
  const plan=planColumns({width:w,height:h,gray,cells:base.cells});
  for(const [key,region] of [['references',plan.reference],['descriptions',plan.description]])for(const b of lineCrops(gray,w,h,region,1,1)){
   const crop=document.createElement('canvas');crop.width=b.x1-b.x0;crop.height=b.y1-b.y0;
   if(Math.ceil(48*crop.width/crop.height)>1024)throw Error('unresolved oversized crop');
   crop.getContext('2d').drawImage(cv,b.x0,b.y0,crop.width,crop.height,0,0,crop.width,crop.height);
   evidence[key].push({...b,x:(b.x0+b.x1)/2,y:(b.y0+b.y1)/2,...await window.recognize(crop.toDataURL('image/png'))});
  }
  return {plan,evidence,designations:bindSpatial(plan,evidence.references,evidence.descriptions),status:'REVIEW_REQUIRED'};
 }catch(e){return {evidence,designations:{status:'REVIEW_REQUIRED',reason:String(e)},status:'REVIEW_REQUIRED'};}
};
