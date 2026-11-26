const fs=require('fs'),p=require('path');const root='C:/Users/lenovo/FACTEA_P0C_Candidate_20261126';const b=p.join(root,'assets/index-BQBO3n5-.js');let t=fs.readFileSync(b,'utf8');function sub(a,b){if(t.split(a).length!==2)throw Error('anchor '+a);t=t.replace(a,b)}
sub('Uy=async(e,a)=>','Uy=async(e,a,asPages=false)=>');
sub('return ju(u.join(\x60\n\x60))','return asPages?u.map(ju):ju(u.join(\x60\n\x60))');
sub('y.push(at),Xs("pdf.ocr_queued"','y.push(at),g.push(null),Xs("pdf.ocr_queued"');
sub('const S=y.length?await Uy(y,a):"",A=ju([...g,S].filter(Boolean).join(\x60\n\x60))','const S=y.length?await Uy(y,a,true):[],A=ju(g.map(page=>page===null?S.shift():page).filter(Boolean).join(\x60\n\x60))');
fs.writeFileSync(b,t);console.log('PDF_OCR_PAGE_ORDER_FIXED');
