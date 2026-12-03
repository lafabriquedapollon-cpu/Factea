// Bounded column reconstruction after OCR: raw strings retained, no spelling correction.
export function bindDesignations({rowCount,references,descriptions}){
 const fail=reason=>({status:'REVIEW_REQUIRED',reason});
 if(!Number.isSafeInteger(rowCount)||rowCount<1||rowCount>100||!Array.isArray(references)||!Array.isArray(descriptions))return fail('invalid shape');
 const valid=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=500&&!/[\r\n]/.test(s);
 if(references.length!==rowCount||references.some(s=>!valid(s)||!/^\d{12}$/.test(s)))return fail('reference structure');
 if(descriptions.some(s=>!valid(s)||!/[\p{L}]/u.test(s)))return fail('description structure');
 if(rowCount===1){if(descriptions.length<1||descriptions.length>3)return fail('continuation bounds');}
 else if(descriptions.length!==rowCount)return fail('ambiguous continuation');
 return {status:'REVIEW_CANDIDATE',rows:references.map((reference,i)=>({reference,descriptionLines:rowCount===1?[...descriptions]:[descriptions[i]]}))};
}
