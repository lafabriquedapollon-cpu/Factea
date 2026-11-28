/** Strict local MAD input, exact centimes, without accepting exponent or silent rounding. */
export function parseMadCents(raw:string):number{
 const s=raw.trim().replace(',','.');
 if(!/^\d+(?:\.\d{1,2})?$/.test(s))throw Error('Montant MAD invalide : deux décimales maximum.');
 const [whole,decimal='']=s.split('.');const n=BigInt(whole)*100n+BigInt(decimal.padEnd(2,'0'));
 if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Montant trop élevé.');
 return Number(n);
}
