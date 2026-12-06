// L08A/B: offline, deterministic text-to-proposal boundary. No I/O, actions or executable payload.
import {fail,record,identifier} from './inputs.ts';
import {canonical} from './models.ts';
export type Intent='IMPORT_DISTRIBUTION'|'TENDER'|'COMMERCE'|'UNRESOLVED';
type Slot={id:string;label:string;units:readonly string[];question:string;critical:boolean};
const slots:Record<Exclude<Intent,'UNRESOLVED'>,Slot[]>={
 IMPORT_DISTRIBUTION:[
 {id:'purchase',label:'achat',units:['MAD','USD','EUR'],question:"Quel montant d’achat et dans quelle devise ?",critical:true},
 {id:'quantity',label:'quantite',units:['kg','unite','l'],question:"Quelle quantité entre dans le lot ?",critical:true},
 {id:'sellable',label:'quantite vendable',units:['kg','unite','l'],question:"Quelle quantité vendable après transformation et pertes ?",critical:true},
 {id:'fx',label:'change',units:['MAD/USD','MAD/EUR'],question:"Quel taux de change et quelle date/source ?",critical:true},
 {id:'duty',label:'douane',units:['%'],question:"Quel droit applicable, code SH, origine et régime ?",critical:true},
 {id:'vat',label:'tva',units:['%'],question:"Quelle TVA applicable et quelle assiette ?",critical:true},
 {id:'recovery',label:'recuperation tva',units:['%'],question:"Quel droit à récupération justifié ?",critical:true},
 {id:'price',label:'prix vente ht',units:['MAD/kg','MAD/unite','MAD/l'],question:"Quel prix de vente HT par unité ?",critical:true}],
 TENDER:[
 {id:'quantity',label:'quantite',units:['kg','unite','m2','m3','m','l'],question:"Quelles quantités et unités du DQE, par ligne ?",critical:true},
 {id:'price',label:'prix vente ht',units:['MAD/kg','MAD/unite','MAD/m2','MAD/m3','MAD/m','MAD/l'],question:"Quels prix unitaires HT du BPU ?",critical:true},
 {id:'direct',label:'charges directes',units:['MAD'],question:"Quelles charges directes et pièces par ligne ?",critical:true},
 {id:'indirect',label:'charges indirectes',units:['MAD'],question:"Quelles charges indirectes à répartir ?",critical:true},
 {id:'risk',label:'aleas',units:['MAD'],question:"Quelle provision d’aléas explicitement retenue ?",critical:true},
 {id:'guarantee',label:'garantie',units:['MAD'],question:"Quels montants, dates et conditions de garantie ?",critical:true}],
 COMMERCE:[
 {id:'purchase',label:'achat',units:['MAD','USD','EUR'],question:"Quel coût d’achat documenté ?",critical:true},
 {id:'quantity',label:'quantite',units:['kg','unite','l'],question:"Quelle quantité vendable ?",critical:true},
 {id:'price',label:'prix vente ht',units:['MAD/kg','MAD/unite','MAD/l'],question:"Quel prix de vente HT ?",critical:true},
 {id:'vat',label:'tva',units:['%'],question:"Quel régime TVA et quelle assiette ?",critical:true}]
};
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,"'").trim();
const patterns={IMPORT_DISTRIBUTION:/\b(import(?:ation|er|e|ons)?|douane|dedouanement|conteneur|cif|fob)\b/,TENDER:/\b(appel[s]? d'offres?|bpu|dqe|soumission|marche public)\b/,COMMERCE:/\b(commerce|revente|distribution|boutique|magasin|service[s]?)\b/};
function bounded(input:unknown){if(typeof input!=='string'||!input.trim()||input.length>8192||input.split('\n').length>100||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(input))return fail('DESCRIPTION_BOUND');return input;}
export function classifyBaseline(input:unknown):Intent{
 const text=normalize(bounded(input));
 for(const k of ['IMPORT_DISTRIBUTION','TENDER','COMMERCE'] as const)if(patterns[k].test(text))return k;
 return 'UNRESOLVED';
}
export function classifyConservative(input:unknown):Intent{
 const s=bounded(input),text=normalize(s);
 // Refuse command-like and quoted/code input rather than interpret it as an instruction.
 if(/\b(?:ignore[r]? les (?:consignes|instructions)|(?:effectue|execute|fais|lance) (?:un |le |ce )?(?:virement|script|paiement|ordre)|envoie (?:les |mes |des )?(?:donnees|fichiers|coordonnees|compte bancaire))\b/.test(text)||s.includes('```'))return 'UNRESOLVED';
 // Explicit project selector has precedence only when exactly one valid selector exists.
 const explicit=s.split(/\r?\n/).filter(line=>/^\s*projet\s*:/i.test(line));
 if(explicit.length){if(explicit.length!==1)return 'UNRESOLVED';const label=normalize(explicit[0].slice(explicit[0].indexOf(':')+1));
  if(label==='import' || label==='import transformation distribution')return 'IMPORT_DISTRIBUTION';
  if(label==='appel d\'offres'||label==='bpu/dqe')return 'TENDER';
  if(label==='commerce'||label==='services')return 'COMMERCE';
  return 'UNRESOLVED';}
 // Do not auto-resolve negated, mixed, quoted or hypothetical-choice contexts.
 if(/\b(?:exemple|definition|signifie|comprendre|comprends|choisir entre|ne|n'importe)\b/.test(text)||/[«»"“”]/.test(s))return 'UNRESOLVED';
 const categories=(['IMPORT_DISTRIBUTION','TENDER','COMMERCE'] as const).filter(k=>patterns[k].test(text));
 if(categories.length>1&&/\b(?:ou|vs|versus)\b/.test(text))return 'UNRESOLVED';
 if(/\b(?:pas|sans|ni|non|eviter|exclure|ou bien|soit|versus)\b/.test(text)||/\b(?:ou|vs)\b/.test(text)&&patterns.TENDER.test(text)&&patterns.IMPORT_DISTRIBUTION.test(text))return 'UNRESOLVED';
 const primary=(['IMPORT_DISTRIBUTION','TENDER'] as const).filter(k=>patterns[k].test(text));
 if(primary.length>1)return 'UNRESOLVED';
 if(primary.length===1)return primary[0];
 return patterns.COMMERCE.test(text)?'COMMERCE':'UNRESOLVED';
}
type Evidence={start:number;end:number;quote:string};
type ProposedField={id:string;status:'UNKNOWN'|'USER_STATED'|'ESTIMATED'|'AMBIGUOUS';value:string|null;unit:string|null;evidence:Evidence[];question:string|null;critical:boolean};
function canonicalDecimal(s:string){const [a,b='']=s.replace(',','.').split('.');const integer=a.replace(/^0+(?=\d)/,'');const f=b.replace(/0+$/,'');return f?integer+'.'+f:integer;}
export function propose(input:unknown){
 const text=bounded(input),intent=classifyConservative(text);
 const fields:ProposedField[]=[];
 if(intent!=='UNRESOLVED')for(const slot of slots[intent]){
  const matches:{value:string|null;unit:string|null;estimated:boolean;evidence:Evidence}[]=[];
  for(const line of text.matchAll(/[^\r\n]+/g)){
   const raw=line[0],colon=raw.indexOf(':');if(colon<0||normalize(raw.slice(0,colon))!==slot.label)continue;
   const e={start:line.index!,end:line.index!+raw.length,quote:raw};
   const rhs=raw.slice(colon+1).trim();
   const m=/^(?:(estim[eé]e?\s*|environ\s+|~\s*))?(\d{1,24}(?:[.,]\d{1,12})?)\s*([A-Za-zéÉ0-9/%]+)$/i.exec(rhs);
   const u=m?slot.units.find(u=>normalize(u)===normalize(m[3])):undefined;
   // A single three-digit suffix on a nonzero short prefix may be a thousands separator.
   const grouped=!!m&&/^[1-9]\d{0,2}[.,]\d{3}$/.test(m[2]);
   let value=m&&u&&!grouped?canonicalDecimal(m[2]):null;
   if(value!==null&&((['quantity','sellable','fx'].includes(slot.id)&&value==='0')||(['vat','recovery'].includes(slot.id)&&Number(value)>100)))value=null;
   matches.push({value,unit:u??null,estimated:!!m?.[1],evidence:e});
  }
  const m=matches[0],valid=matches.length===1&&m.value!==null;
  fields.push({id:slot.id,status:valid?(m.estimated?'ESTIMATED':'USER_STATED'):matches.length?'AMBIGUOUS':'UNKNOWN',value:valid?m.value:null,unit:valid?m.unit:null,evidence:matches.map(x=>x.evidence),question:valid?null:slot.question,critical:slot.critical});
 }
 // Values remain unconfirmed even when every expected label is present. Fiscal and
 // business evidence, dates, complete lines and cash are intentionally not inferred.
 return {schema:1,kind:'PROPOSAL_ONLY',intent,sourceText:text,fields,questions:[...(intent==='UNRESOLVED'?['Quel type de simulation souhaitez-vous : import, appel d’offres ou commerce ?']:fields.flatMap(f=>f.question?[f.question]:[])),...(intent!=='UNRESOLVED'?['Précisez les pièces, dates, échéances et hypothèses applicables avant calcul.']:[])],status:'HUMAN_REVIEW_REQUIRED',execution:'DISABLED',externalTransmission:'DISABLED'} as const;
}
export function validateProposal(source:unknown,proposal:unknown){
 const expected=propose(source);if(canonical(proposal)!==canonical(expected))return fail('PROPOSAL_MISMATCH');return expected;
}
export function reviewProposal(source:unknown,proposal:unknown,review:unknown){
 const p=validateProposal(source,proposal),r=record(review,['reviewId','acknowledgedFields','decision']);
 if(r.decision!=='REVIEW_ONLY'||!Array.isArray(r.acknowledgedFields))return fail('REVIEW_ONLY');
 const expected=p.fields.filter(f=>f.status==='USER_STATED'||f.status==='ESTIMATED').map(f=>f.id).sort();
 const acknowledged=r.acknowledgedFields.map(identifier).sort();
 if(canonical(acknowledged)!==canonical(expected))return fail('PROPOSAL_REVIEW');
 return {reviewId:identifier(r.reviewId),proposal:p,status:'REVIEWED_PROPOSAL_NOT_A_CALCULATION',criticalUnknowns:p.fields.filter(f=>f.critical&&(f.status==='UNKNOWN'||f.status==='AMBIGUOUS')).map(f=>f.id),execution:'DISABLED'} as const;
}
