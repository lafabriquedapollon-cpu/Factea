import {QaCompanyRoles} from './components/QaCompanyRoles.tsx';
import {qaRolesTarget,QA_COMPANIES} from './data/qaCompanyRoles.ts';
import {companyDatabase} from './domain/osCompanyCatalog.ts';
import {OsCompanyGate} from './components/OsCompanyGate.tsx';
import {createRoot} from 'react-dom/client';
import {Os18EntryGate} from './components/Os18EntryGate.tsx';
import {extensionLabTarget} from './data/extensionQualificationScope.ts';
import './style.css';
const name='factea-docu-lab-os18-source',el=document.getElementById('root')!;
const roleRoute=new URLSearchParams(location.search).get('roles')==='1';
if(roleRoute||import.meta.env.VITE_FACTEA_PES_ROLES==='1'){if(roleRoute&&qaRolesTarget(companyDatabase(QA_COMPANIES[0].id)))createRoot(el).render(<QaCompanyRoles/>);else el.textContent='Recette des rôles non activée. Aucune donnée ouverte.';}
else if(extensionLabTarget(name)){createRoot(el).render(new URLSearchParams(location.search).get('companies')==='1'?<OsCompanyGate/>:<Os18EntryGate name={name}/>);if('serviceWorker'in navigator)window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js')})}else el.textContent='Origine FACTEA non autorisée. Aucune donnée ouverte.';
