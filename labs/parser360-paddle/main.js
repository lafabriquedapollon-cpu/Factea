import { PaddleOCR } from '@paddleocr/paddleocr-js';
let ocr;
window.initOCR = async () => {
 const start = performance.now();
 ocr = await PaddleOCR.create({
   textDetectionModelName:'PP-OCRv6_small_det',
   textRecognitionModelName:'PP-OCRv6_small_rec',
   textDetectionModelAsset:{url:location.origin+'/models/det.tar'},
   textRecognitionModelAsset:{url:location.origin+'/models/rec.tar'},
   ortOptions:{backend:'wasm',wasmPaths:location.origin+'/ort/',numThreads:1},
   worker:false
 });
 return {ms:performance.now()-start};
};
window.runOCR = async (dataUrl) => {
 const binary=atob(dataUrl.split(',')[1]);
 const blob=new Blob([Uint8Array.from(binary,c=>c.charCodeAt(0))],{type:'image/png'});
 const start=performance.now();
 const [r]=await ocr.predict(blob);
 if(!Array.isArray(r.items)) throw Error('missing OCR items');
 return {ms:performance.now()-start,items:r.items.map(i=>({text:i.text,score:i.score,poly:i.poly})),metrics:r.metrics,runtime:r.runtime};
};
window.finishOCR=()=>ocr?.dispose();
window.readyOCR=true;
