// Dedicated, fictitious stock/simulation fixture; no live I/O or product changes.
import assert from 'node:assert/strict';
import {parseArchiveBackup,archiveBackupWire} from '../../src/data/archiveBackup.ts';
import {emptyBusinessState,parseBusinessState} from '../../src/data/businessState.ts';
import {applyBusinessCommand} from '../../src/domain/businessProfile.ts';
import {emptyStockValueRegister,proposeStockValue} from '../../src/domain/stockValueCommands.ts';
import {stockBalances} from '../../src/domain/stock.ts';
import {mutateSimulationRegistry} from '../../src/domain/smartCalculator/registry.ts';
import {templateValues} from '../../src/domain/smartCalculator/demoExamples.ts';
import {parseOsBackup} from '../../src/data/osBackup.ts';
export async function restorationFixture(core,reminders,openingOnly=false){
 const original=await parseArchiveBackup(core.archive);
 const {base,versions}=structuredClone(original.base);
 const day='2026-12-14',stamp=day+'T12:00:00.000Z',articleId='pes-restore-stock-01';
 assert.ok(!base.catalog.some(c=>c.id===articleId||c.designation==='PES restauration article fictif'));
 const catalog=[...base.catalog,{id:articleId,designation:'PES restauration article fictif',unit:'Pièce',lastUnitPriceHT:92,vatRate:20,usageCount:0,createdAt:stamp,updatedAt:stamp}];
 const business=base.business??emptyBusinessState();
 let profile=applyBusinessCommand(business.profile,business.profile.revision,{kind:'CONFIGURE',activity:'TRADE',activityDetail:'',stockEnabled:true},business.stock,catalog);
 profile=applyBusinessCommand(profile,profile.revision,{kind:'CLASSIFY',articleId,itemType:'PRODUCT_TRACKED'},business.stock,catalog);
 let stock=business.stock,register=business.valuation?.register??emptyStockValueRegister();
 const baseStockRevision=business.valuation?.baseStockRevision??stock.revision;
 for(const [id,kind,quantityMilli,amountCents] of [['pes-restore-opening','OPENING',100000,920000],['pes-restore-receipt','IN',50000,550000]].slice(0,openingOnly?1:2)){
  const next=proposeStockValue(profile,stock,register,{profileRevision:profile.revision,stockRevision:stock.revision,valueRevision:register.revision},{kind:'MOVE',movement:{kind,id,articleId,date:day,quantityMilli,reason:'Fixture restauration PES'},cost:{kind:'KNOWN',goods:{id:id+'-cost',reference:'Fixture PES',amountCents,certainty:'CONFIRMED'},direct:[],reason:'Coût fictif explicite'}},catalog,day);
  stock=next.stock;register=next.register;
 }
 assert.equal(stockBalances(stock).find(x=>x.articleId===articleId).quantityMilli,openingOnly?100000:150000);
 base.catalog=catalog;base.business=parseBusinessState({version:1,profile,stock,valuation:{version:1,baseStockRevision,register}},catalog);
 if(base.version===11||base.version===12)base.baseVersion=Math.max(base.baseVersion,9);else base.version=Math.max(base.version,9);
 const archive=await archiveBackupWire({base,versions},original.archives);
 const id='pesRestoreSimulation';
 let simulations=mutateSimulationRegistry(core.simulations,core.simulations.revision,{kind:'CREATE',id,draft:{title:'PES restauration fictive',kind:'IMPORT_DISTRIBUTION',values:templateValues('IMPORT_DISTRIBUTION'),price:'250',favorable:'280',adverse:'220',sourceText:''}});
 simulations=mutateSimulationRegistry(simulations,simulations.revision,{kind:'VALIDATE',id,expectedRevision:1,reviewedAt:'2026-12-06T14:00:00.000Z',acknowledged:true});
 const wire=await parseOsBackup({version:16,core:{...core,archive,simulations},reminders});
 assert.ok(wire.core.simulations.simulations.some(s=>s.id===id&&s.versions.length===1));
 return wire;
}
