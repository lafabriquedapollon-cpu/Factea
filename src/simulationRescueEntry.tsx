import {mountRescue} from './simulationRescueUi.tsx';
import {SC_RELEASE_DB,scRescueReleaseOrigin} from './data/simulationReleaseScope.ts';
const el=document.getElementById('root')!;
if(scRescueReleaseOrigin())mountRescue(el,SC_RELEASE_DB);else el.textContent='Origine FACTEA non autorisée. Aucune donnée ouverte.';
