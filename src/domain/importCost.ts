import {allocate,div,fromDecimal,quantize,rational} from './smartCalculator/exact.ts';

// Exact, side-effect-free allocation of declared HT values in MAD.
export function importCost(lines: readonly {id:string;quantity:string;unitPrice:string}[], fees:string){
 if(!Array.isArray(lines)||lines.length<2||lines.length>50)throw Error('Au moins deux articles distincts sont requis.');
 const moneyMinor=(value:string)=>{
  if(typeof value!=='string'||!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value))throw Error('Montant HT invalide : 2 décimales maximum.');
  const [w,frac='']=value.replace(',','.').split('.');
  const cents=BigInt(w)*100n+BigInt(frac.padEnd(2,'0'));
  return cents;
 };
 const rows=lines.map(({id,quantity,unitPrice})=>{
  if(typeof quantity!=='string'||!/^[1-9][0-9]{0,5}$/.test(quantity))throw Error('Quantité entière strictement positive requise.');
  const qty=BigInt(quantity), unit=moneyMinor(unitPrice);
  if(unit===0n)throw Error('Prix HT strictement positif requis.');
  return {id,qty,goods:qty*unit};
 });
 const charge=moneyMinor(fees);
 const splits=new Map(allocate(charge,rows.map(x=>({id:x.id,weight:rational(x.goods)}))).map(x=>[x.id,x.minor]));
 const goods=rows.reduce((a,r)=>a+r.goods,0n);
 const items=rows.map(x=>{
  const allocated=splits.get(x.id);if(allocated===undefined)throw Error('Ventilation incomplète.');const total=x.goods+allocated;
  return {id:x.id,goodsMinor:String(x.goods),feesMinor:String(allocated),totalMinor:String(total),unitMinor:String(quantize(div(rational(total,100n),fromDecimal(String(x.qty))),2,'HALF_AWAY'))};
 });
 return {goodsMinor:String(goods),feesMinor:String(charge),totalMinor:String(goods+charge),items};
}
