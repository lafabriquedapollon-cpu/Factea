import {initializeSimulationLab,exportSimulationLab,reviewSimulationMigration,openSimulationLab,reviewSimulationReconciliation,confirmSimulationReconciliation} from '../../src/data/archiveRepository.ts';
export async function checkProductionFence(){
 const name='factea-docu-lab-u3c-sc16-prod-fence-'+crypto.randomUUID();
 const before=await indexedDB.databases();
 if(import.meta.env.DEV)throw Error('Production fence requires compiled build');
 const outcomes=await Promise.allSettled([initializeSimulationLab(name,{}),exportSimulationLab(name),reviewSimulationMigration(name),Promise.resolve().then(()=>openSimulationLab(name)),reviewSimulationReconciliation(name,'invalid',1,{}),confirmSimulationReconciliation(name,'invalid',1,{},{},true)]);
 const after=await indexedDB.databases();
 if(outcomes.some(x=>x.status!=='rejected'||!String(x.reason).includes('SC qualification isolée requise'))||before.some(x=>x.name===name)||after.some(x=>x.name===name))throw Error('Production fence failed');
 return {mode:import.meta.env.MODE,dev:import.meta.env.DEV,refused:outcomes.length,dbCreated:false};
}
