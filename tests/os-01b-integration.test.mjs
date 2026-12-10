import test from 'node:test';
import assert from 'node:assert/strict';
import {projectOsCatalogue,legacyOsViewAllowed,legacyOsGate} from '../src/domain/osModuleRegistry.ts';
import {defaultOsPreferences,parseOsPreferences,loadOsPreferences,saveOsPreferences,osHomeModules,osPreferencesKey} from '../src/domain/osPreferences.ts';
const active={loaded:true,activity:'MIXED',stock:true,finance:true,expenses:true,assistant:true,projects:true,profitability:true,contracts:true,calculatorAvailable:true};
const storage=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
test('legacy routes preserve four R18 gates, projects and contracts; core and profitability workspace policy unchanged',()=>{
 const routes={stock:'stock',treasury:'finance',agenda:'finance',management:'finance',expenses:'expenses',assistant:'assistant',projects:'projects',contracts:'contracts'};
 for(const [route,id] of Object.entries(routes)){
  assert.equal(legacyOsGate(route),id);assert.equal(legacyOsViewAllowed(route,active),true);
  for(const state of [false,null])assert.equal(legacyOsViewAllowed(route,{...active,[id]:state}),false);
 }
 for(const route of ['home','history','memory','editor','profitability','creditSimulation'])assert.equal(legacyOsViewAllowed(route,active),true);
});
test('device preferences persist by repository and never own business flags',()=>{
 const s=storage(),p={version:1,order:['assistant','commercial'],hidden:['stock'],favorites:['assistant']};
 assert.equal(saveOsPreferences(s,'prod',p),true);
 assert.equal(osPreferencesKey('prod'),'factea-os-ui-v1:prod');
 assert.deepEqual(loadOsPreferences(s,'prod'),parseOsPreferences(p));assert.deepEqual(loadOsPreferences(s,'lab'),defaultOsPreferences());
 const cat=projectOsCatalogue(active),before=JSON.stringify(cat),home=osHomeModules(cat,p);
 assert.equal(home[0].id,'assistant');assert.equal(home[0].favorite,true);assert.ok(!home.some(m=>m.id==='stock'||m.id==='documents'));
 assert.equal(JSON.stringify(cat),before);assert.equal(cat.find(m=>m.id==='stock').availability,'active');
});
test('hidden/favorites cannot activate inactive or future modules',()=>{
 const c=projectOsCatalogue({...active,finance:false,assistant:false});
 const home=osHomeModules(c,{version:1,order:['finance','smart-calculator','documents'],hidden:[],favorites:['finance','documents']});
 assert.ok(!home.some(m=>['finance','agenda','smart-calculator','assistant','documents','automations'].includes(m.id)));
});
test('malformed preferences and unavailable storage fail safely, invalid writes preserve previous',()=>{
 const s=storage(),key=osPreferencesKey('test'),p=defaultOsPreferences();
 assert.equal(saveOsPreferences(s,'test',p),true);const old=s.getItem(key);
 for(const bad of [{...p,version:2},{...p,hidden:['unknown']},{...p,order:['stock','stock']},{...p,enabled:{stock:true}},null]){
  assert.throws(()=>parseOsPreferences(bad));assert.equal(saveOsPreferences(s,'test',bad),false);assert.equal(s.getItem(key),old);
 }
 for(const raw of ['{bad',JSON.stringify({...p,version:2}),'x'.repeat(8193)]){s.setItem(key,raw);assert.deepEqual(loadOsPreferences(s,'test'),p);}
 const deny={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};
 assert.deepEqual(loadOsPreferences(deny,'test'),p);assert.equal(saveOsPreferences(deny,'test',p),false);
});
