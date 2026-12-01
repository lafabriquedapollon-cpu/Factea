import {assistantNorm} from './smartAssistant.ts';

export const BRIDGE_LEXICON_VERSION=1 as const;
// Curated seed, not a language model or a general Darija dictionary.
export const PRODUCT_WORDS=[
 ['chaise','chaises','korsi','koursi','kursi','كرسي','كراسي'],
 ['table','tables','tawla','طاولة','طاولات'],
 ['fauteuil','fauteuils'],
 ['canape','canapes','kanape'],
 ['tabouret','tabourets'],
 ['bureau','bureaux'],
 ['banquette','banquettes'],
 ['pouf','poufs'],
 ['coussin','coussins'],
 ['matelas'],
 ['lit','lits'],
 ['armoire','armoires'],
 ['etagere','etageres'],
 ['buffet','buffets'],
 ['commode','commodes'],
 ['rideau','rideaux'],
 ['tapis'],
] as const;
export const MATERIAL_WORDS=[
 ['métal','metal','metallique','metalliques','حديد','hdid'],
 ['acier','acier'],
 ['fer','fer'],
 ['inox','inox'],
 ['aluminium','aluminium','alu'],
 ['bois','bois','khcheb','خشب'],
 ['tissu','tissu','tissus','قماش','qmach'],
 ['toile','toile','toiles'],
 ['velours','velours'],
 ['cuir','cuir'],
 ['simili','simili','skaï','skai'],
 ['plastique','plastique'],
 ['rotin','rotin'],
 ['mousse','mousse'],
] as const;
const productAliases=new Map<string,string>();
for(const group of PRODUCT_WORDS)for(const alias of group)productAliases.set(assistantNorm(alias),group[0]);
const materials=new Map<string,string>();
for(const [label,...aliases] of MATERIAL_WORDS)for(const alias of aliases)materials.set(assistantNorm(alias),label);
const words=(s:string)=>s.match(/[\p{L}\p{N}]+/gu)??[];
const priceWords=new Set(['prix','tarif','tarifs','devis','chhal','ch7al','taman','thaman','ثمن','سعر','بشحال']);
const connectors=new Set(['en','de','du','des','la','le','les','avec','et','a','pour','s','il','vous','plait','svp','merci','bonjour','bonsoir','salam','salut','bghit','bghina','je','veux','voudrais','souhaite','nous','voulons','besoin','combien','coute','coutent','quel','quelle','quels','quelles','proposer','pouvez','faire','un','une','demande','fi','b','wa','3afak','aafak','عفاك']);
const modifiers=new Set(['empilable','empilables','pliante','pliantes','pliant','pliants','rembourre','rembourree','rembourrees','rembourres','tapisse','tapissees','tapisses','tapisse','avec','noir','noire','noirs','noires','blanc','blanche','blancs','blanches','beige','beiges','gris','grise','grises','bleu','bleue','bleus','bleues','vert','verte','verts','vertes','rouge','rouges','marron','naturel','naturelle','assise','dossier','structure','revetement','pieds','accoudoirs','sur','mesure','livraison']);
export type BridgeRequest={articleText:string;query:string;quantity:number;attributes:string[];intent:'QUOTE_REQUEST'|'UNSPECIFIED';candidateIds:string[];quantityCandidateIds:string[]};
type Ref={id:string;designation:string;unit:string};
/** Deliberately bounded: one known product concept, one positive integer,
 * adjacent in either order, all other tokens recognized as context.
 * Never infer price, tax, selection or financial intent from an amount. */
export function extractBridgeRequest(s:string,catalog:readonly Ref[]):BridgeRequest|null{
 if(/[\r\n%<>=@]/u.test(s)||/[-+−./,]\s*\d/u.test(s)||/\d\s*[-+−./,]\s*\d/u.test(s)||/\d[^\s!?.,]*[.,]\d/u.test(s))return null;
 const normalized=s.replace(/\b9mach\b/g,'qmach').replace(/\bch7al\b/g,'chhal').replace(/\b3afak\b/g,'aafak');
 const ts=words(normalized),numbers=[...normalized.matchAll(/\d+/g)];
 // Numeric Darija spellings are normalized upstream only when explicitly supported.
 if(numbers.length!==1||!ts.length||ts.length>80)return null;
 const n=numbers[0][0],q=Number(n);if(!/^[1-9]\d{0,6}$/.test(n)||!Number.isSafeInteger(q))return null;
 const qi=ts.indexOf(n);if(qi<0)return null;
 const concepts=ts.map((t,i)=>({i,t,key:productAliases.get(t)})).filter(t=>t.key!==undefined);
 if(concepts.length!==1)return null;
 const a=concepts[0];if(Math.abs(a.i-qi)!==1)return null;
 const attributes:string[]=[];
 let intent:BridgeRequest['intent']='UNSPECIFIED';
 for(let i=0;i<ts.length;i++){
  if(i===a.i||i===qi)continue;
  const t=ts[i],material=materials.get(t);
  if(material){if(!attributes.includes(material))attributes.push(material);continue}
  if(priceWords.has(t)){intent='QUOTE_REQUEST';continue}
  if(connectors.has(t)||modifiers.has(t))continue;
  return null;
 }
 const matched=catalog.filter(c=>words(assistantNorm(c.designation)).some(t=>productAliases.get(t)===a.key));
 const compatible=matched.filter(c=>/^(piece|pieces|unite|unites|u|pc|pcs)$/.test(assistantNorm(c.unit)));
 return {articleText:a.t,query:a.key!,quantity:q,attributes,intent,candidateIds:matched.map(c=>c.id),quantityCandidateIds:compatible.map(c=>c.id),};
}
