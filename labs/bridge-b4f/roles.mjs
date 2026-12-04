function normalize(s){return s.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[’‘]/g,"'").replace(/œ/g,'oe').toLowerCase().replace(/[\u0660-\u0669\u06f0-\u06f9]/g,c=>String(c.charCodeAt(0)&15));}
function canonical(raw){
 // Validate typographic thousands groups before NFKD loses the separator.
 // Require consistent NBSP/NNBSP, never ambiguous ASCII space.
 const grouped=raw.replace(/(?<![\p{L}\p{N}.,\u00a0\u202f])(\p{Nd}{1,3})([\u00a0\u202f])\p{Nd}{3}(?:\2\p{Nd}{3})*(?![\p{L}\p{N}\u00a0\u202f]|[.,]\p{Nd}{3})/gu,m=>m.replace(/[\u00a0\u202f]/gu,''));
 let s=normalize(grouped);
 const phrase=(pattern,value)=>{s=s.replace(new RegExp('(^|[^\\p{L}\\p{N}])(?:'+pattern+')(?=$|[^\\p{L}\\p{N}])','gu'),(_,prefix)=>prefix+value);};
 // Closed multilingual lexicon; normalized offsets are not original offsets.
 phrase('شامل\\s+و\\s*بدون\\s+الضريبة','ttc ht');
 phrase('شامل\\s+(?:الضريبة|للضريبة)','ttc');
 phrase('بدون\\s+(?:الضريبة|ضريبة)|بلا\\s+(?:الضريبة|ضريبة)','ht');
 phrase('الثمن\\s+الاجمالي|الثمن\\s+الإجمالي|budget\\s+kamel','budget total');
 phrase('للواحدة|للوحدة|l\\s+wa7da|l\\s+wahda','par piece');
 phrase('درهم(?:ا|ات)?|دراهم','dh');
 phrase('يورو|اورو|أورو','eur');
 phrase("العدد\\s+المطلوب\\s+هو|الكمية\\s+المطلوبة\\s+هي|l3adad\\s+li\\s+bghina\\s+howa|l3adad|العدد|nombre\\s+d'articles\\s+a\\s+commander",'quantite');
 phrase('خاصنا\\s+بالضبط|khasna\\s+menhom\\s+bddabt|il\\s+en\\s+faudrait\\s+exactement|il\\s+nous\\s+en\\s+faut\\s+exactement','quantite');
 phrase('عرض\\s+ثمن|عرض\\s+الثمن','devis');
 phrase('الثمن|تمن','prix');
 phrase('من\\s+الخشب','en bois');
 phrase('من\\s+المعدن','en metal');
 phrase('من\\s+البلاستيك','en plastique');
 phrase('b\\s+finition|avec\\s+une\\s+finition\\s+en','finition');
 for(const [w,n] of [['trois|tlata|ثلاثة',3],['cinq|khmsa|خمسة',5],['sept|seb3a|سبعة',7]])phrase(w,String(n));
 return s;
}
function extract(raw,catalog){
 const blank=()=>({product:null,quantity:null,quoted_amount:null,unit_price_ht:null,attributes:[],abstain:true});
 const result=(reason,detail={})=>({prediction:blank(),reason,...detail});
 if(typeof raw!=='string'||!raw.trim()||raw.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(raw))return result('invalid_input');
 const s=canonical(raw),esc=x=>x.replace(/[$.*+?^{}()|[\]\\]/g,'\\$&');
 const bounded=x=>new RegExp('(?:^|[^\\p{L}\\p{N}])('+x+')(?=$|[^\\p{L}\\p{N}])','gu');
 const forbidden=/(?:^|[^\p{L}\p{N}])(?:pas|ne|annul\p{L}*|refus\p{L}*|finalement|correction|entre|environ|minimum|maximum|ou|ref|reference|code|hauteur|largeur|dimension\p{L}*|remise|acompte|solde|eur|usd|dollar\p{L}*|autres?|different\p{L}*|bla|machi|machy|wla|ma bghit|ما|لا|بلا|stock|disponibles?|matssiftch|ما\s+تبعثش|لغيت|مازال|mazal|مرجع|المرجع|رقم\s+المرجع|توصيل|vendu\p{L}*|photo|annulation|livre\p{L}*|manque\p{L}*|retour\p{L}*)(?=$|[^\p{L}\p{N}])/u;
 if(forbidden.test(s)||/[<>@=%€$]/u.test(s)||/\d\s*(?:x|×|[-–—/]|a)\s*\d/u.test(s)||/\d[\s\u00a0\u202f]+\d/u.test(s)||/(?:^|[^\p{L}\p{N}])[-+]\s*\d/u.test(s)||/\d[.,]\d+[.,]\d/u.test(s)||/\d\s*(?:cm|mm|kg|litres?|kilos?|grammes?|m2|m²)(?=$|[^\p{L}\p{N}])/u.test(s))return result('ambiguity_or_unsupported_context');
 const spans=[];
 for(const p of catalog)for(const a of p.aliases){const alias=normalize(a);for(const m of s.matchAll(bounded(esc(alias)))){const start=m.index+m[0].length-m[1].length;spans.push({id:p.id,start,end:start+m[1].length,text:m[1]});}}
 spans.sort((a,b)=>(b.end-b.start)-(a.end-a.start)||a.start-b.start||a.id.localeCompare(b.id));
 const unique=[];
 for(const m of spans){const overlap=unique.filter(x=>m.start<x.end&&x.start<m.end);if(overlap.some(x=>x.start===m.start&&x.end===m.end&&x.id!==m.id))return result('catalog_collision');if(!overlap.length)unique.push(m);}
 if(unique.length!==1)return result('catalog_missing_or_multiple',{mentions:[...new Set(unique.map(x=>x.id))]});
 const article=unique[0],item=catalog.find(p=>p.id===article.id);
 if(!item||!/^(?:piece|pieces|unite|unites|u|pc|pcs)$/u.test(normalize(item.unit)))return result('unsupported_unit');
 const numbers=[...s.matchAll(/(?<![\p{L}\p{N}])\d{1,7}(?:[.,]\d{1,2})?(?![\p{L}\p{N}]|[.,]\d)/gu)].map(m=>({start:m.index,end:m.index+m[0].length,text:m[0],value:Number(m[0].replace(',','.'))}));
 if(/(?<![\p{L}\p{N}])\d{8,}(?![\p{L}\p{N}])/u.test(s)||/(?<![\p{L}\p{N}])\d+[.,]\d{3,}(?![\p{L}\p{N}])/u.test(s))return result('numeric_format');
 const currency='(?:mad|dh|dirhams?)';
 const priceCandidates=numbers.filter(n=>new RegExp('^\\s*'+currency+'(?=$|[^\\p{L}\\p{N}])','u').test(s.slice(n.end))||new RegExp('(?:^|[^\\p{L}\\p{N}])'+currency+'\\s*$','u').test(s.slice(0,n.start)));
 if(priceCandidates.length>1)return result('multiple_amounts');
 const price=priceCandidates[0]??null,rest=numbers.filter(n=>n!==price);
 if(rest.length!==1||!Number.isInteger(rest[0].value)||rest[0].value<=0)return result('quantity_missing_or_ambiguous');
 const q=rest[0];
 const gap=q.end<=article.start?s.slice(q.end,article.start):article.end<=q.start?s.slice(article.end,q.start):null;
 const adjacent=gap!==null&&/^[\s,:;.!؟!?،()[\]—–]*$/u.test(gap);
 const before=s.slice(Math.max(0,q.start-55),q.start),after=s.slice(q.end,q.end+22);
 const qtyMarker=/(?:^|[^\p{L}\p{N}])(?:quantite(?:\s+souhaitee)?|qte|nombre|il\s+nous\s+en\s+faudrait|il\s+me\s+faudrait|bghit|bghina(?:\s+menhom)?|بغيت|بغينا|الكمية)\s*[:،,]?\s*$/u.test(before);
 const explicitUnit=/^\s*(?:pieces?|unites?)(?=$|[^\p{L}\p{N}])/u.test(after);
 const request=/(?:^|[^\p{L}\p{N}])(?:devis|offre|commande\p{L}*|chiffr\p{L}*|prix|tarif|budget|besoin|faudrait|souhaite\p{L}*|voudrai\p{L}*|veut|veux|bghit|bghina|taman|ch7al|bch7al|3afak|بغيت|بغينا|عفاك|الثمن|تمن|شحال|كم)(?=$|[^\p{L}\p{N}])/u.test(s)||/[?؟]/u.test(s);
 const bare=adjacent&&s.slice(0,Math.min(q.start,article.start)).trim()===''&&s.slice(Math.max(q.end,article.end)).replace(/[.!?؟\s]/gu,'')==='';
 // An adjacent article/quantity and a currency-tagged amount are a literal quote
 // candidate, not a confirmed transaction or an inferred unit price.
 const bareQuote=adjacent&&price!==null&&s.slice(0,Math.min(q.start,article.start,price.start)).trim()==='';
 // Closed prefix or explicit quantity label, not arbitrary "pour".
 const labelled=qtyMarker&&/^[\s,:;.!؟!?،()[\]—–]*(?:quantite|qte|nombre)(?:\s+souhaitee)?\s*[:،,]?\s*$/u.test(s.slice(article.end,q.start));
 const quotePrefix=adjacent&&price!==null&&q.start<article.start&&article.end<=price.start&&/^(?:pour|proposition\s+pour)\s*$/u.test(s.slice(0,q.start));
 if(!(adjacent||qtyMarker||(explicitUnit&&request))||!(request||bare||bareQuote||labelled||quotePrefix))return result('quantity_role_unproven');
 if(!price&&new RegExp('(?:^|[^\\p{L}\\p{N}])'+currency+'(?=$|[^\\p{L}\\p{N}])','u').test(s))return result('currency_without_amount');
 let basis=null,ht=null,quoted=null;
 if(price){
  const left=Math.max(0,...[article.end,q.end].filter(x=>x<=price.start));
  const right=Math.min(s.length,...[article.start,q.start].filter(x=>x>=price.end));
  const context=s.slice(left,right);
  const htRx=/(?:^|[^\p{L}\p{N}])(?:ht|hors\s+taxe[s]?)(?=$|[^\p{L}\p{N}])/u;
  const hasHT=htRx.test(context),anyHT=htRx.test(s);
  const hasTTC=/(?:^|[^\p{L}\p{N}])(?:ttc|toutes\s+taxes\s+comprises)(?=$|[^\p{L}\p{N}])/u.test(s);
  const hasTotal=/(?:^|[^\p{L}\p{N}])(?:total|global|budget)(?=$|[^\p{L}\p{N}])/u.test(s);
  const unit=/(?:^|[^\p{L}\p{N}])(?:unitaire|(?:a\s+)?l[' ]unite|a\s+la\s+piece|la\s+piece|par\s+(?:piece|unite)|\/\s*(?:piece|unite))(?=$|[^\p{L}\p{N}])/u.test(context);
  if((anyHT&&hasTTC)||(hasTotal&&unit))return result('contradictory_price_basis');
  // The unit marker must not be an unresolved question or a negated assertion.
  const unresolved=/(?:a\s+preciser|a\s+confirmer|a\s+verifier|non\s+confirm(?:e|ee|es|ees)\b|non\s+valide(?:e|es|ees)?\b|(?:ht|ttc|unitaire|piece|unite)\s*[?؟]|base\s+(?:unitaire\s+)?(?:inconnue|incertaine|non\s+confirmee)|khasna\s+n3rfo|خاص\s+التاكيد|خاص\s+التأكيد|واش\s+par\s+piece|wach\s+par\s+piece)/u.test(s);
  const affirmativeUnit=unit&&!unresolved;
  if(hasHT&&affirmativeUnit&&!hasTTC&&!hasTotal){basis='UNIT_HT';ht=price.value;}
  else{basis=hasTotal?'TOTAL':hasTTC?(affirmativeUnit?'UNIT_TTC':'TTC_UNSPECIFIED_UNIT'):hasHT?'HT_UNSPECIFIED_UNIT':'UNSPECIFIED';quoted=price.value;}
 }
 const materials=['métal','bois','cuir','velours','acier','tissu','toile','aluminium','plastique','verre','inox','coton','lin'];
 const attributes=materials.filter(m=>new RegExp('(?:^|[^\\p{L}\\p{N}])(?:en|finition|avec|et|matiere)\\s+'+esc(normalize(m))+'(?=$|[^\\p{L}\\p{N}])','u').test(s));
 return {prediction:{product:article.id,quantity:q.value,quoted_amount:quoted,unit_price_ht:ht,attributes,abstain:false},reason:'literal_roles_supported',evidence:{article,quantity:q,price,basis,normalizedText:s,requiresConfirmation:true}};
}
export {extract};
