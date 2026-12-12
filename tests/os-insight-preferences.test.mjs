import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultInsightRules} from '../src/domain/osIntelligence.ts';
import {insightPreferencesKey,readInsightPreferences,saveInsightPreferences,repairInsightPreferences,readLocalIntelligence} from '../src/domain/osInsightPreferences.ts';
import {projectOsAgenda} from '../src/domain/osAgenda.ts';
import {newDocument} from '../src/domain/documents.ts';
const name='factea-test',today='2026-12-12',rules=defaultInsightRules();
const store=()=>{const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}};
const locks=()=>{const tails=new Map();return (key,fn)=>{const p=(tails.get(key)??Promise.resolve()).then(fn);tails.set(key,p.catch(()=>{}));return p}};
const at='2025-01-01T00:00:00.000Z',client={id:'c',name:'Client fictif',company:'',createdAt:at};
const reminder=(id,dueDate,createdAt=at)=>({kind:'CREATE',id,target:{kind:'CONTACT',id:'c',createdAt},dueDate,reason:'Motif confidentiel fictif',at});
const events=[reminder('today',today),reminder('late','2026-12-11'),reminder('orphan',today,'2024-01-01T00:00:00.000Z')];
const doc={...newDocument('FACTURE',20),id:'f',number:'F-2026-001',date:'2026-12-01',dueDate:'2026-12-11',status:'FINALIZED',client:'Client fictif',lines:[{id:'l',designation:'Gants',unit:'Boîte',quantity:1,unitPriceHT:200,vatRate:20,discountPercent:0}],payments:[]};
const agenda=(finance=true)=>projectOsAgenda({clients:[client],documents:[doc],reminders:{version:1,revision:events.length,events},revision:events.length,modules:{version:1,revision:1,enabled:{finance,expenses:true,assistant:true}}},today);
test('absent preference defaults read only; device/repository isolation',async()=>{
 const s=store(),a=readInsightPreferences(s,name);assert.equal(a.status,'READY');assert.equal(a.value.revision,0);assert.deepEqual(a.value.rules,rules);assert.equal(s.data.size,0);
 const r=await saveInsightPreferences(s,name,locks(),a.value,{...rules,horizon:30});assert.equal(r.status,'READY');assert.equal(r.value.revision,1);assert.equal(readInsightPreferences(s,'other').value.rules.horizon,7);
 assert.deepEqual(Object.keys(JSON.parse(s.data.get(insightPreferencesKey(name)))).sort(),['revision','rules','version']);
});
test('compare-and-set serialized across concurrent reviewed edits',async()=>{
 const s=store(),lock=locks(),old=readInsightPreferences(s,name).value;
 const [a,b]=await Promise.all([saveInsightPreferences(s,name,lock,old,{...rules,horizon:30}),saveInsightPreferences(s,name,lock,old,{...rules,reminders:false})]);
 assert.equal(a.status,'READY');assert.equal(b.status,'CONFLICT');assert.equal(readInsightPreferences(s,name).value.rules.horizon,30);
});
test('no-op does not increment; unsupported locks or bad rules do not write',async()=>{
 const s=store(),lock=locks(),a=readInsightPreferences(s,name).value;
 assert.deepEqual(await saveInsightPreferences(s,name,lock,a,rules),{status:'READY',value:a});
 assert.equal(s.data.size,0);assert.equal((await saveInsightPreferences(s,name,undefined,a,{...rules,horizon:30})).status,'LOCK_UNAVAILABLE');
 assert.equal((await saveInsightPreferences(s,name,lock,a,{...rules,horizon:3})).status,'INVALID_RULES');assert.equal(s.data.size,0);
});
test('corrupt and oversized records fail closed, explicit repair only',async()=>{
 const s=store(),lock=locks(),k=insightPreferencesKey(name);s.setItem(k,'{');
 assert.equal(readInsightPreferences(s,name).status,'INVALID');assert.equal((await repairInsightPreferences(s,name,lock,false)).status,'CONFLICT');assert.equal(s.getItem(k),'{');
 s.setItem(k,'x'.repeat(1025));assert.equal(readInsightPreferences(s,name).status,'INVALID');
 const r=await repairInsightPreferences(s,name,lock,true);assert.equal(r.status,'READY');assert.equal(r.value.revision,1);assert.equal((await repairInsightPreferences(s,name,lock,true)).status,'CONFLICT');
});
test('read and write failures explicit; no fake saved result',async()=>{
 const deny={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};
 assert.equal(readInsightPreferences(deny,name).status,'UNAVAILABLE');
 const s=store(),a=readInsightPreferences(s,name).value;s.setItem=()=>{throw Error('quota')};
 assert.equal((await saveInsightPreferences(s,name,locks(),a,{...rules,horizon:30})).status,'WRITE_FAILED');
 assert.equal(readInsightPreferences(s,name).value.revision,0);
});
test('real OS agenda projection: exact cents, orphan excluded, finance module respected',async()=>{
 const s=store(),r=await readLocalIntelligence(s,name,async()=>agenda());assert.equal(r.status,'READY');assert.equal(r.result.total,3);
 assert.equal(r.result.items.find(x=>x.target.id==='f').remainingCents,24000);
 assert.ok(!r.result.items.some(x=>x.target.id==='orphan'));
 const disabled=await readLocalIntelligence(s,name,async()=>agenda(false));assert.equal(disabled.status,'READY');assert.equal(disabled.result.finance,'DISABLED');assert.equal(disabled.result.total,2);assert.equal(s.data.size,0);
});
test('invalid preferences skip business read; source failure not empty success',async()=>{
 const s=store();let called=false;s.setItem(insightPreferencesKey(name),'bad');
 assert.deepEqual(await readLocalIntelligence(s,name,async()=>{called=true;return agenda()}),{status:'UNAVAILABLE',reason:'PREFERENCES'});assert.equal(called,false);
 assert.deepEqual(await readLocalIntelligence(store(),name,async()=>{throw Error('invalid snapshot')}),{status:'UNAVAILABLE',reason:'SOURCE'});
});
test('configuration changes during async snapshot invalidate result',async()=>{
 const s=store(),old=readInsightPreferences(s,name).value;
 const result=await readLocalIntelligence(s,name,async()=>{await saveInsightPreferences(s,name,locks(),old,{...rules,reminders:false});return agenda()});
 assert.deepEqual(result,{status:'UNAVAILABLE',reason:'STALE_PREFERENCES'});
});
