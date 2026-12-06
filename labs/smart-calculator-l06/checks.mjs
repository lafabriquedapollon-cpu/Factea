import {calculateVat} from '../../src/domain/smartCalculator/fiscal.ts';
const decimal=n=>{const s=(n/100).toFixed(2).replace(/0+$/,'').replace(/\.$/,'');return s||'0'};
export function run(rows){
 const a=(id,value)=>({kind:'MANUAL',id,value,validFrom:'2026-01-01',validThrough:'2026-12-31',evidence:'Synthetic',reviewId:'r'});
 for(const r of rows){const v=calculateVat({version:1,asOf:'2026-12-06',policy:{currency:'MAD',scale:2,mode:'HALF_AWAY'},basis:r.basis,amount:decimal(r.amount),rate:a('rate',decimal(r.rate)),recovery:a('recovery',decimal(r.recovery)),evidenceId:'inv',paymentDate:'2026-12-15'});if(JSON.stringify(v.amounts)!==JSON.stringify(r.expected))throw Error('Oracle mismatch '+JSON.stringify(r));}
 return rows.length;
}
