export interface ParsedLine {designation:string;unit:string;quantity:number|null;unitPriceHT:number|null;vatRate:number|null;discountPercent:number|null;origins?:{vatRate?:string|null}}
export interface RawQuote {source?:{kind:string;name:string};client:{name?:string;address?:string;ice?:string;ifNumber?:string};object?:string;date?:string;currency?:string;globalDiscountPercent?:number;lines:ParsedLine[]}
export interface Evidence {kind:string;ht:number[];vat:number[];ttc:number[];rates:number[];vatBreakdown?:{rate:number;amounts:number[]}[];globalDiscounts?:number[];ambiguous:boolean;structured?:boolean;lineCount?:number;sourceRows?:unknown[]}
export interface ExtractedDocument {kind:string;name:string;text:string;tables:string[][][];warnings:string[]}
export interface Issue {code:string;field:string;severity:'ERROR'|'WARNING';message:string}
export interface Canonical {lines:ParsedLine[];quote:{globalDiscountPercent:number};issues:Issue[];status:'READY'|'REVIEW_REQUIRED'}
export function extract(doc:ExtractedDocument,fallback:RawQuote):{raw:RawQuote;evidence:Evidence};
export function check<T extends Canonical>(canonical:T,ev:Evidence,calculate:(doc:any)=>{totalHT:number;totalVAT:number;totalTTC:number}):T;
export function canMerge(a:ParsedLine,b?:ParsedLine):boolean;
export function mergeRows(a:ParsedLine,b:ParsedLine):ParsedLine|null;

