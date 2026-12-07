import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {SmartCalculatorLab} from '../../src/components/SmartCalculatorLab.tsx';
import {exportSimulationLab,mutateSimulationLab} from '../../src/data/archiveRepository.ts';
import '../../src/style.css';
const name=new URLSearchParams(location.search).get('db')??'';
if(!import.meta.env.DEV||!['127.0.0.1','localhost'].includes(location.hostname)||!name.startsWith('factea-docu-lab-u3c-sc16-'))throw Error('Lab only');
const persistence={read:async()=>(await exportSimulationLab(name)).simulations,write:(expected:number,cmd:unknown)=>mutateSimulationLab(name,expected,cmd)};
function Lab(){const [open,setOpen]=useState(true);return <main>{open?<SmartCalculatorLab onBack={()=>setOpen(false)} persistence={persistence}/>:<button onClick={()=>setOpen(true)}>Rouvrir le calculateur</button>}</main>;}
createRoot(document.getElementById('root')!).render(<Lab/>);
