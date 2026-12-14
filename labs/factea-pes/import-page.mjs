import {importCost} from './import-cost.mjs';
const form=document.querySelector('form'), result=document.querySelector('#result'), error=document.querySelector('#error');
const money=minor=>new Intl.NumberFormat('fr-MA',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(minor)/100)+' DH';
const reset=()=>{result.hidden=true;result.textContent='';delete result.dataset.proof;error.textContent='';};
form.addEventListener('input',reset);
form.addEventListener('submit',e=>{
 e.preventDefault();
 reset();
 try{
  const v=new FormData(form);
  const data=importCost(['A','B'].map(id=>({id,quantity:v.get('qty'+id),unitPrice:v.get('price'+id)})),v.get('fees'));
  result.textContent=['Achats HT : '+money(data.goodsMinor),'Frais HT : '+money(data.feesMinor),'Coût total HT : '+money(data.totalMinor),...data.items.map(x=>x.id+' · frais : '+money(x.feesMinor)+' · coût unitaire : '+money(x.unitMinor))].join('\n');
  result.dataset.proof=JSON.stringify(data);
  result.hidden=false;
 }catch(e){error.textContent=e instanceof Error?e.message:'Saisie invalide.';}
});
