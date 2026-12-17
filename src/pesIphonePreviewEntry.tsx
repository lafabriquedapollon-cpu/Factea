import {createRoot} from 'react-dom/client';
import {App} from './App.tsx';
import {PES_IPHONE_DB,pesIphoneTarget} from './data/pesIphonePreviewScope.ts';
import {inspectOsQualification,confirmOsQualificationRecovery,admittedOsRepository} from './data/osQualificationGate.ts';
import './style.css';
const el=document.getElementById('root')!;
async function start(){
 if(!pesIphoneTarget(PES_IPHONE_DB))throw Error('Origine FACTEA R75 non autorisée. Aucune donnée ouverte.');
 let state=await inspectOsQualification(PES_IPHONE_DB);
 if(state==='ABSENT'){
  const response=await fetch('/pes-fixture.factea',{credentials:'same-origin'});
  if(!response.ok||response.redirected)throw Error('Fixture fictive indisponible');
  await confirmOsQualificationRecovery(PES_IPHONE_DB,new Uint8Array(await response.arrayBuffer()),'PES donnees fictives seulement',true);
  state=await inspectOsQualification(PES_IPHONE_DB);
 }
 if(state!=='READY')throw Error('Base fictive non admissible.');
 const repo=await admittedOsRepository(PES_IPHONE_DB);
 const company=await repo.company();
 if(company.name!=='FACTEA PES FICTIF')throw Error('Société fictive requise.');
 createRoot(el).render(<App labRepository={repo}/>);
 if('serviceWorker'in navigator){await navigator.serviceWorker.register('/sw.js');}
}
void start().catch(e=>{el.textContent=String(e);});
