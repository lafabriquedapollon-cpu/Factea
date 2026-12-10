import {SC_RELEASE_MODE,scReleaseOrigin} from './data/simulationReleaseScope.ts';
import {SimulationReleaseGate} from './components/SimulationReleaseGate.tsx';
import {ARCHIVE_CANDIDATE_MODE,ARCHIVE_CANDIDATE_DB,archiveCandidateOrigin,ARCHIVE_RELEASE_MODE,ARCHIVE_RESCUE_MODE,archiveReleaseOrigin} from './data/archiveCandidate.ts';import{ArchiveLabRepository}from'./data/archiveLabRepository.ts';
import React from 'react';import{createRoot}from'react-dom/client';import{App}from'./App.tsx';import './style.css';import{RELEASE}from'./data/release.ts';import{ReleaseGate}from'./components/ReleaseGate.tsx';import{RescueScreen}from'./components/RescueScreen.tsx';const root=createRoot(document.getElementById('root')!);
if(SC_RELEASE_MODE){root.render(scReleaseOrigin()?<SimulationReleaseGate/>:<main className="app-shell"><h1>Origine FACTEA non autorisée</h1><p>Aucune donnée locale n’est ouverte.</p></main>)}
else if(ARCHIVE_RELEASE_MODE){
 if(!archiveReleaseOrigin())root.render(<main className="app-shell"><h1>Origine FACTEA non autorisée</h1><p>Aucune donnée locale n’est ouverte.</p></main>);
 else if(ARCHIVE_RESCUE_MODE)root.render(<RescueScreen archiveName={ARCHIVE_CANDIDATE_DB}/>);
 else {const repo=new ArchiveLabRepository(ARCHIVE_CANDIDATE_DB);root.render(<ReleaseGate labRepository={repo}><App labRepository={repo}/></ReleaseGate>)}
}else if(ARCHIVE_CANDIDATE_MODE){
 if(!archiveCandidateOrigin())root.render(<main className="app-shell"><h1>Qualification locale uniquement</h1><p>Cette version de test ne peut pas ouvrir les données sur cette origine.</p></main>);
 else if(import.meta.env.MODE==='archive-rescue-candidate')root.render(<RescueScreen archiveName={ARCHIVE_CANDIDATE_DB}/>);
 else {const repo=new ArchiveLabRepository(ARCHIVE_CANDIDATE_DB);root.render(<ReleaseGate labRepository={repo}><App labRepository={repo}/></ReleaseGate>)}
}else root.render(import.meta.env.MODE==='rescue'?<RescueScreen/>:RELEASE?<ReleaseGate><App/></ReleaseGate>:<App/>);

if((SC_RELEASE_MODE?scReleaseOrigin():ARCHIVE_RELEASE_MODE?archiveReleaseOrigin():!ARCHIVE_CANDIDATE_MODE||archiveCandidateOrigin())&&import.meta.env.PROD&&'serviceWorker'in navigator){window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(e=>console.warn('PWA indisponible',e))})}
