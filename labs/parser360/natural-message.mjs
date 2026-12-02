// Bounded local commercial-message grammar, lab only. No automatic draft,
// no guessing catalog article, tax, currency, discount or price basis.
// Preserve original transcript; unsupported syntax is a review, not a partial proposal.
const normalize=s=>String(s??'').normalize('NFKC').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,' ').replace(/[ \t]+/g,' ').trim();
const numbers={'un':1,'une':1,'deux':2,'trois':3,'quatre':4,'cinq':5,'six':6,'sept':7,'huit':8,'neuf':9,'dix':10,'onze':11,'douze':12,'vingt':20,'trente':30,'quarante':40,'cinquante':50,'soixante':60,'cent':100,'cent vingt':120,'deux cents':200,'mille':1000,'jouj':2,'jooj':2,'tlata':3,'khamsa':5,'achra':10,'miya':100,'mia':100,'khamsin':50,'جوج':2,'ثلاثة':3,'تلاتة':3,'مية':100,'مئة':100,'خمسين':50};
const normNumber=x=>normalize(x).replace(/-/g,' ');
function value(s){
 const n=normNumber(s);if(Object.hasOwn(numbers,n))return numbers[n];
 if(!/^\d+(?:[.,]\d{1,6})?$/.test(n))return null;const v=Number(n.replace(',','.'));return Number.isFinite(v)&&v>=0&&v<=1e9?v:null;
}
const escape=s=>s.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&');
const nPattern='(?:\\d+(?:[.,]\\d{1,6})?|'+Object.keys(numbers).sort((a,b)=>b.length-a.length).map(escape).join('|')+')';
const halt=(reason)=>({status:'REVIEW_REQUIRED',lines:[],reason,requiresConfirmation:true});
// Derive only the exact designation and a bounded lexical plural, never the ID.
const aliases=d=>/^\p{L}{3,80}$/u.test(d)&&!/[sxz]$/u.test(d)?[d,d+'s']:[d];
const unsafe=/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u;
const unitForms={'piece':'piece','pieces':'piece','unite':'piece','unites':'piece','u':'piece','pc':'piece','pcs':'piece','metre':'metre','metres':'metre','m':'metre'};
const unitPriceForms={'par piece':'piece','par unite':'piece','piece':'piece','chacune':'piece','chacun':'piece','l piece':'piece','للقطعة':'piece','le metre':'metre','par metre':'metre','l metre':'metre'};
const basisPattern=Object.keys(unitPriceForms).sort((a,b)=>b.length-a.length).map(escape).join('|');
export function proposeMessage(original,catalog){
 if(typeof original!=='string'||unsafe.test(original)||original.length>1500||!Array.isArray(catalog)||catalog.length>1000)return halt('input limit');
 let s=normalize(original);if(!s||/[\r\n]/.test(s))return halt('empty or multiline');
 // No silent dropping of commercially meaningful text. Whitelist full clauses.
 if(/(?:^|[\s,;])(?:pas|non|ne|mais|entre|ou|finalement|sauf|sans|remise|acompte|ttc|total|eur|usd|ma|machi)(?=$|[\s,;])|(?:ما\s|بغيتش|مابغيتش|مش)|[-−+€$%]/u.test(s))return halt('negation, ambiguity or unsupported commercial term');
 if(/\d\s+\d/.test(s))return halt('ambiguous grouped number');
 s=s.replace(/^(?:3afak|bghit|عافاك|بغيت|bonjour|svp)\s+/u,'');
 // Decimal commas must not be split. Use token-aware separator instead.
 const parts=[];let start=0;
 for(const m of s.matchAll(/;\s*|,\s+(?:w\s+)?|\s+(?:et|w|و)\s+/gu)){parts.push(s.slice(start,m.index).trim());start=m.index+m[0].length}parts.push(s.slice(start).trim());
 if(parts.length>20||parts.some(p=>!p))return halt('invalid clause count');
 const available=[],seen=new Set();
 for(const item of catalog){
  if(!item||typeof item.id!=='string'||!item.id.trim()||seen.has(item.id)||unsafe.test(item.id)||typeof item.designation!=='string'||typeof item.unit!=='string'||unsafe.test(item.designation)||unsafe.test(item.unit)||!item.designation.trim()||item.designation.length>160||item.unit.length>80)return halt('invalid catalog');
  seen.add(item.id);const d=normalize(item.designation);for(const name of aliases(d))available.push({name,item});
 }
 const names=[...new Set(available.map(x=>x.name))].sort((a,b)=>b.length-a.length);
 if(!names.length||names.some(x=>!x))return halt('catalog missing');
 const articlePattern=names.map(escape).join('|');
 const expr=new RegExp('^('+nPattern+')\\s+(?:(metres?|pieces?)\\s+de\\s+)?('+articlePattern+')\\s+(?:a\\s+|b\\s+|ب\\s*)?('+nPattern+')\\s*(dh|dhs|mad|dirhams?|درهم)(?:\\s+(ht|hors taxe|hors taxes))?(?:\\s+('+basisPattern+'))?$','u');
 const lines=[];
 for(const part of parts){
  const m=part.match(expr);if(!m)return halt('unsupported clause');
  const [,q,quantityUnit,name,p,cur,ht,basis]=m;
  const matched=available.filter(x=>x.name===name);const unique=[...new Map(matched.map(x=>[x.item.id,x.item])).values()];
  if(unique.length!==1)return halt('ambiguous article');
  const item=unique[0],qty=value(q),price=value(p),unit=unitForms[normalize(item.unit)];
  if(qty===null||qty<=0||price===null||!unit||unit==='piece'&&!Number.isInteger(qty))return halt('invalid quantity or price');
  if(quantityUnit&&unitForms[quantityUnit]!==unit||basis&&unitPriceForms[basis]!==unit)return halt('unit conflict');
  // Both the unit-price basis AND HT need to be explicit. Never infer from context.
  const explicit=Boolean(ht&&basis);
  lines.push({id:item.id,designation:item.designation,unit:item.unit,quantity:qty,quotedAmount:price,unitPriceHT:explicit?price:null,vatRate:null,sourceClause:part,priceBasis:explicit?'EXPLICIT_UNIT_HT':'UNKNOWN'});
 }
 return{status:lines.every(x=>x.unitPriceHT!==null)?'PROPOSAL':'CLARIFY_BASIS',lines,requiresConfirmation:true,original,currency:'MAD'};
}
