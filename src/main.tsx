import React from 'react';import{createRoot}from'react-dom/client';import{App}from'./App.tsx';import './style.css';import{RELEASE}from'./data/release.ts';import{ReleaseGate}from'./components/ReleaseGate.tsx';import{RescueScreen}from'./components/RescueScreen.tsx';createRoot(document.getElementById('root')!).render(import.meta.env.MODE==='rescue'?<RescueScreen/>:RELEASE?<ReleaseGate><App/></ReleaseGate>:<App/>);

if(import.meta.env.PROD&&'serviceWorker'in navigator){window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(e=>console.warn('PWA indisponible',e))})}
