import {createRoot} from 'react-dom/client';
import {Os17EntryGate} from './components/Os17EntryGate.tsx';
import {osCompiledTarget,OS_REHEARSAL_MODE,OS_RELEASE_MODE,OS_REHEARSAL_DB} from './data/osQualificationScope.ts';
import './style.css';
const name=(OS_REHEARSAL_MODE||OS_RELEASE_MODE)?OS_REHEARSAL_DB:'factea-docu-lab-u3c-sc16-os04-app',el=document.getElementById('root')!;
if(osCompiledTarget(name)){createRoot(el).render(<Os17EntryGate name={name}/>);if('serviceWorker'in navigator)window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js')})}else el.textContent='Origine FACTEA non autorisée. Aucune donnée ouverte.';
