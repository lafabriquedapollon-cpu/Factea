import type {CatalogItem} from './types.ts';
import {assistantNorm} from './smartAssistant.ts';
export const BRIDGE_VERSION=1 as const;
export const BRIDGE_MAX_LENGTH=2000;
type CatalogRef=Pick<CatalogItem,'id'|'designation'|'unit'>;
export type BridgeCandidate={articleId:string;designation:string;unit:string};
export type BridgeAnalysis={ok:false;reason:string}|{ok:true;version:1;candidates:BridgeCandidate[];matchCount:number;quantity:number|null;unitPriceHT:number|null;notes:string[];requiresConfirmation:true};
const bad=(reason:string):BridgeAnalysis=>({ok:false,reason});
const boundary='[^\\p{L}\\p{N}]';
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const unsafe=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u;
const num=(s:string,decimals:number):number|null=>{if(!new RegExp('^\\d{1,7}(?:[,.]\\d{1,'+decimals+'})?$').test(s))return null;const n=Number(s.replace(',','.'));return Number.isFinite(n)&&n>=0?n:null};
const unitKind=(s:string)=>/^(piece|pieces|unite|unites|u|pc|pcs)$/.test(assistantNorm(s))?'PIECE':/^(m|metre|metres)$/.test(assistantNorm(s))?'METRE':null;
const variants=(s:string)=>{const n=assistantNorm(s);return /^\p{L}{3,80}$/u.test(n)&&!n.endsWith('s')?[n,n+'s']:[n]};
const has=(s:string,a:string)=>new RegExp('(?:^|'+boundary+')'+escape(a)+'(?=$|'+boundary+')','u').test(s);
/** Pure advisory single-message extraction. Never binds a client, infers VAT or uses catalogue price.
 * Explicit confirmation is required even if the catalogue match is unique. */
export function analyzeBridgeMessage(raw:string,catalog:readonly CatalogRef[]):BridgeAnalysis{
 if(typeof raw!=='string'||!raw.trim()||raw.length>BRIDGE_MAX_LENGTH||unsafe.test(raw))return bad('Message invalide ou trop long (2 000 caractères maximum).');
 if(!Array.isArray(catalog)||catalog.length>10000)return bad('Catalogue indisponible ou trop volumineux pour cette analyse.');
 const seen=new Set<string>(),matches:{row:CatalogRef;aliases:string[]}[]=[];
 const s=assistantNorm(raw).replace(/\bch7al\b/g,'chhal').replace(/\b3afak\b/g,'aafak');
 for(const a of catalog){
  if(!a||typeof a.id!=='string'||!a.id.trim()||seen.has(a.id)||typeof a.designation!=='string'||typeof a.unit!=='string')return bad('Références catalogue incohérentes.');
  seen.add(a.id);
  if(!a.designation.trim()||a.designation.length>160||unsafe.test(a.designation)||a.unit.length>80||unsafe.test(a.unit))continue;
  const aliases=variants(a.designation).filter(x=>x.length>=2&&x.length<=160);
  if(aliases.some(x=>has(s,x)))matches.push({row:a,aliases});
 }
 const notes:string[]=[];let quantity:number|null=null,unitPriceHT:number|null=null;
 const ambiguous=/[\r\n]/u.test(raw)||/\d[\s\u00a0\u202f]+\d/u.test(raw)||/[<>@=]/u.test(raw)||/\p{Nd}/u.test(s.replace(/[0-9]/g,''))||/\d\s*(?:x|×|[-–—/]|a)\s*\d/u.test(s)||/(?:^|[^\p{L}\p{N}])(?:ou|environ|peut-etre|entre|minimum|maximum|pas|sauf|annul\p{L}*|refus\p{L}*|finalement|au lieu|bla|mach[iy]|wla|ma bghit)(?=$|[^\p{L}\p{N}])/u.test(s);
 if(matches.length===1&&!ambiguous){
  const {row,aliases}=matches[0],kind=unitKind(row.unit);
  const alias=aliases.map(escape).sort((a,b)=>b.length-a.length).join('|');
  const prefix='(?:^|[^\\p{L}\\p{N}.,+/-])(\\d{1,7}(?:[.,]\\d{1,3})?)\\s+';
  const qr=kind==='PIECE'?new RegExp(prefix+'(?:'+alias+')(?=$|'+boundary+')','gu'):kind==='METRE'?new RegExp(prefix+'(?:metres?|m)(?=$|'+boundary+')','gu'):null;
  const qs=qr?[...s.matchAll(qr)]:[];
  const ps=[...s.matchAll(/(?:^|[^\p{L}\p{N}.,+/-])(\d{1,7}(?:[.,]\d{1,2})?)\s*(?:dh|mad)\s+ht\s*(?:\/\s*|par\s+)(piece|unite|metre|m)(?=$|[^\p{L}\p{N}])/gu)];
  const digits=[...s.matchAll(/\d+(?:[.,]\d+)?/gu)];
  const accounted=[...qs,...ps].map(m=>{const start=m.index!+m[0].indexOf(m[1]);return start+':'+m[1]});
  const exactNumbers=digits.every(m=>accounted.includes(m.index+':'+m[0]));
  if(qs.length===1&&exactNumbers){const q=num(qs[0][1],3);if(q!==null&&q>0&&(kind==='METRE'||Number.isInteger(q)))quantity=q}
  if(quantity!==null&&ps.length===1&&exactNumbers&&kind===unitKind(ps[0][2])&&!/\b(?:ttc|total|remise|acompte|solde)\b/u.test(s))unitPriceHT=num(ps[0][1],2);
 }
 if(matches.length!==1)notes.push(matches.length?'Plusieurs correspondances : choisissez l’article.':'Aucun article reconnu : recherchez-le manuellement.');
 if(ambiguous||quantity===null)notes.push('Quantité à vérifier ou saisir.');
 if(unitPriceHT===null)notes.push('Prix unitaire HT à saisir ou confirmer ; aucune estimation automatique.');
 return {ok:true,version:BRIDGE_VERSION,candidates:matches.slice(0,20).map(({row})=>({articleId:row.id,designation:row.designation,unit:row.unit})),matchCount:matches.length,quantity,unitPriceHT,notes,requiresConfirmation:true};
}
