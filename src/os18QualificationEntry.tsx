import {OsCompanyGate} from './components/OsCompanyGate.tsx';
import {createRoot} from 'react-dom/client';
import {Os18EntryGate} from './components/Os18EntryGate.tsx';
import {extensionLabTarget} from './data/extensionQualificationScope.ts';
import './style.css';
const name='factea-docu-lab-os18-source',el=document.getElementById('root')!;
if(extensionLabTarget(name)){createRoot(el).render(new URLSearchParams(location.search).get('companies')==='1'?<OsCompanyGate/>:<Os18EntryGate name={name}/>);if('serviceWorker'in navigator)window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js')})}else el.textContent='Origine FACTEA non autorisée. Aucune donnée ouverte.';
