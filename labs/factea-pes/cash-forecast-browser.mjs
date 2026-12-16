import {cashSchedule} from '../../src/domain/smartCalculator/cash.ts';

const form=document.querySelector('form'),out=document.querySelector('output');
const money=v=>new Intl.NumberFormat('fr-MA',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(v)/100)+' DH';
const event=(id,date,kind,minor,obligationId,certainty)=>({id,date,kind,minor,obligationId,evidence:'Pièce fictive '+id,certainty});
const minor=v=>{
 if(typeof v!=='string'||!/^(0|[1-9][0-9]{0,8})$/.test(v))throw Error('Saisir les montants en dirhams entiers');
 return String(BigInt(v)*100n);
};
form.onsubmit=e=>{
 e.preventDefault();out.removeAttribute('role');delete out.dataset.proof;
 try{
  const v=new FormData(form),openingMinor=minor(v.get('opening')),receivable=minor(v.get('receivable')),due=minor(v.get('due'));
  const events=[event('receipt','2026-12-03','SALE',minor(v.get('receipt')),'collected','CONFIRMED'),event('payment','2026-12-04','SUPPLIER',minor(v.get('payment')),'paid','CONFIRMED')];
  const pending=[event('collect','2026-12-10','SALE',receivable,'receivable','ASSUMED'),event('settle','2026-12-11','SUPPLIER',due,'supplier','ASSUMED')];
  const base={version:2,currency:'MAD',scale:2,start:'2026-12-01',end:'2026-12-31',openingMinor,openingObligations:[]};
  const installments=pending.map(x=>({id:x.obligationId,dueDate:x.date,kind:x.kind,obligationId:x.obligationId,minor:x.minor,paymentEventIds:[],evidence:x.evidence}));
  const actual=cashSchedule({...base,events,installments});
  const assume=v.get('assume')==='on';
  const forecast=assume?cashSchedule({...base,events:[...events,...pending],installments:installments.map(({id,...x})=>({id,...x,paymentEventIds:[pending.find(p=>p.obligationId===id).id]}))}):null;
  const line=(title,value)=>{const p=document.createElement('p');p.textContent=title+' : '+money(value);return p};
  const render=[line('Caisse réelle',actual.closingMinor),line('Créance non encaissée',actual.installments[0].unpaidMinor),line('Échéance non payée',actual.installments[1].unpaidMinor)];
  if(forecast)render.push(line('Prévision (encaissement intégral supposé)',forecast.closingMinor));
  out.replaceChildren(...render);
  out.dataset.proof=JSON.stringify({openingMinor,actual:{status:actual.status,closingMinor:actual.closingMinor,unpaidNotInCashForecast:actual.unpaidNotInCashForecast,rows:actual.rows.map(({id,amount,certainty,balanceMinor})=>({id,amount,certainty,balanceMinor})),unpaid:actual.installments.map(x=>x.unpaidMinor)},forecast:forecast&&{status:forecast.status,closingMinor:forecast.closingMinor,assumed:forecast.rows.filter(x=>x.certainty==='ASSUMED').map(({id,amount,certainty,balanceMinor})=>({id,amount,certainty,balanceMinor})),unpaid:forecast.installments.map(x=>x.unpaidMinor)}});
 }catch(err){out.setAttribute('role','alert');out.textContent=String(err);}
};
