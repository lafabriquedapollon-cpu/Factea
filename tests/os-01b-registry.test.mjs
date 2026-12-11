import test from 'node:test';
import assert from 'node:assert/strict';
import {OS_MODULE_IDS,OS_CATALOGUE,projectOsCatalogue,requestOsEntry} from '../src/domain/osModuleRegistry.ts';
import {viewAllowed,recommendModules} from '../src/domain/modules.ts';
const active={loaded:true,activity:'MIXED',stock:true,finance:true,expenses:true,assistant:true,projects:true,profitability:true,contracts:true,calculatorAvailable:true};
test('catalogue identities unique, dependencies resolve, entries explicit',()=>{
 assert.deepEqual(OS_CATALOGUE.map(m=>m.id),[...OS_MODULE_IDS]);
 assert.equal(new Set(OS_MODULE_IDS).size,OS_MODULE_IDS.length);
 for(const m of OS_CATALOGUE){assert.ok(m.dependencies.every(id=>OS_MODULE_IDS.includes(id)&&id!==m.id));assert.equal(m.entry===null,m.scope==='future');}
});
test('future and partial capabilities not promoted to full services',()=>{
 const m=projectOsCatalogue(active);
 for(const id of ['documents','automations']){const x=m.find(v=>v.id===id);assert.equal(x.availability,'coming-soon');assert.equal(x.canRequestActivation,false);assert.equal(requestOsEntry(active,id),null);}
 assert.equal(m.find(v=>v.id==='contacts').scope,'partial');
 assert.equal(m.find(v=>v.id==='agenda').scope,'partial');
 assert.equal(requestOsEntry(active,'unknown'),null);
 assert.equal(requestOsEntry(active,'__proto__'),null);
});
test('not loaded and unknown states fail closed, no accidental activation',()=>{
 const s={...active,loaded:false};
 for(const id of OS_MODULE_IDS)assert.equal(requestOsEntry(s,id),null);
 const unknown={...active,assistant:null,stock:null,projects:null,profitability:null,contracts:null,finance:null,expenses:null};
 for(const id of ['assistant','stock','projects','profitability','contracts','finance','agenda','expenses'])assert.equal(requestOsEntry(unknown,id),null);
 assert.throws(()=>projectOsCatalogue({...active,finance:'true'}));
});
test('legacy visibility parity for all 128 combinations, no data mutation',()=>{
 const fields=['stock','finance','expenses','assistant','projects','profitability','contracts'];
 const routes={stock:'stock',finance:'treasury',expenses:'expenses',assistant:'assistant',projects:'projects',profitability:'profitability',contracts:'contracts'};
 for(let mask=0;mask<128;mask++){
  const s={...active,...Object.fromEntries(fields.map((f,i)=>[f,Boolean(mask&(1<<i))]))};
  const old=JSON.stringify(s);
  for(const id of fields){assert.equal(requestOsEntry(s,id)!==null,s[id]);assert.equal(projectOsCatalogue(s).find(m=>m.id===id).availability,s[id]?'active':'inactive');}
  for(const id of ['stock','finance','expenses','assistant'])assert.equal(requestOsEntry(s,id)!==null,viewAllowed(routes[id],s));
  assert.equal(requestOsEntry(s,'agenda')!==null,s.finance);assert.equal(requestOsEntry(s,'smart-calculator')!==null,true);
  assert.equal(requestOsEntry(s,'commercial').view,'home');assert.equal(JSON.stringify(s),old);
 }
});
test('calculator uses its own guarded route independently of assistant state',()=>{
 assert.deepEqual(requestOsEntry(active,'smart-calculator'),{kind:'legacy-view',view:'calculator'});
 for(const s of [{...active,calculatorAvailable:false},{...active,calculatorAvailable:null}])assert.equal(requestOsEntry(s,'smart-calculator'),null);
 for(const assistant of [true,false,null])assert.equal(requestOsEntry({...active,assistant},'smart-calculator').view,'calculator');
 assert.equal(projectOsCatalogue(active).find(m=>m.id==='smart-calculator').canRequestActivation,false);
});
test('recommendations project historical activity policy without modifying states',()=>{
 for(const activity of ['CRAFT','SERVICES','TRADE','MIXED','OTHER',null]){
  const s={...active,activity,stock:false,finance:false,expenses:false};
  const m=projectOsCatalogue(s);
  for(const id of ['stock','finance','expenses','assistant'])assert.equal(m.find(x=>x.id===id).recommended,recommendModules(activity).includes(id));
  assert.equal(m.find(x=>x.id==='finance').availability,'inactive');
 }
});
