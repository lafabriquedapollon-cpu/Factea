import type { FinancialLine } from './types.ts';
/** V2 parity: preserve the recovered operation order and rounding. */
export const roundMoney=(n:number):number=>Math.round((n+Number.EPSILON)*100)/100;
export const clampPercent=(n:number):number=>Math.min(100,Math.max(0,Number.isFinite(n)?n:0));
export const lineGross=(l:FinancialLine):number=>roundMoney(l.quantity*l.unitPriceHT);
export const lineNet=(l:FinancialLine):number=>roundMoney(lineGross(l)*(1-clampPercent(l.discountPercent)/100));
export function calculate(doc:{lines:readonly FinancialLine[];globalDiscountPercent:number}) {
 const sum=doc.lines.reduce((a,l)=>a+lineNet(l),0);
 const factor=1-clampPercent(doc.globalDiscountPercent)/100;
 const totalHT=roundMoney(sum*factor);
 const totalVAT=roundMoney(doc.lines.reduce((a,l)=>{const taxable=l.quantity*l.unitPriceHT*(1-clampPercent(l.discountPercent)/100)*factor;return a+taxable*(clampPercent(l.vatRate)/100)},0));
 return {linesHT:roundMoney(sum),globalDiscount:roundMoney(sum-totalHT),totalHT,totalVAT,totalTTC:roundMoney(totalHT+totalVAT)};
}
function validVat(n:number){if(!Number.isFinite(n)||n<0||n>100)throw new RangeError('TVA invalide');return n}
function validPrice(n:number){if(!Number.isFinite(n)||n<0)throw new RangeError('Prix invalide');return n}
export function unitHTFromTTC(ttc:number,vat:number){return Math.round((roundMoney(validPrice(ttc))/(1+validVat(vat)/100)+Number.EPSILON)*1e6)/1e6}
export function unitTTCFromHT(ht:number,vat:number){return roundMoney(validPrice(ht)*(1+validVat(vat)/100))}
export const htAtNewVatKeepingTTC=(ht:number,oldVat:number,newVat:number)=>unitHTFromTTC(unitTTCFromHT(ht,oldVat),newVat);


/** Admission guard: preserve canonical rounding, reject unsafe monetary totals. */
export function safeMoneyCents(n:number):number{
 const c=Math.round(n*100);if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(c))throw Error('Montant hors limites monétaires sûres');return c;
}
export function safeCalculatedTotals(doc:{lines:readonly FinancialLine[];globalDiscountPercent:number}){
 for(const l of doc.lines){safeMoneyCents(lineGross(l));safeMoneyCents(lineNet(l))}
 const t=calculate(doc);for(const x of Object.values(t))safeMoneyCents(x);
 if(safeMoneyCents(t.totalHT)+safeMoneyCents(t.totalVAT)!==safeMoneyCents(t.totalTTC))throw Error('Totaux monétaires incohérents');
 return t;
}
