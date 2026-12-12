import test from 'node:test';import assert from 'node:assert/strict';
import {parseBusinessConfiguration,parseConfigurationLibrary,previewBusinessConfiguration,MAX_FIELDS_PER_MODULE,MAX_CONFIGURATIONS} from '../src/domain/osBusinessConfiguration.ts';
const field={id:'reference',label:'Référence interne',type:'TEXT'};
const config={version:1,id:'atelier',label:'Atelier',activity:'CRAFT',modules:[{module:'contacts',fields:[field]},{module:'projects',fields:[{id:'reference',label:'Référence dossier',type:'TEXT'}]}]};
test('strict configuration shape and canonical module ordering, fresh immutable projection',()=>{
 const raw=structuredClone(config);raw.modules.reverse();const prior=JSON.stringify(raw);const parsed=parseBusinessConfiguration(raw);assert.deepEqual(parsed,config);assert.equal(JSON.stringify(raw),prior);assert.notEqual(parsed.modules[0].fields[0],raw.modules[1].fields[0]);
});
test('unknown versions, modules, keys and field types refused',()=>{
 for(const value of [{...config,version:2},{...config,active:true},{...config,activity:'CUSTOM'},{...config,modules:[{module:'finance',fields:[field]}]},{...config,modules:[{module:'contacts',fields:[{...field,type:'HTML'}]}]},{...config,modules:[{module:'contacts',fields:[{...field,required:true}]}]}])assert.equal(parseBusinessConfiguration(value),null);
});
test('reject duplicate module, field id and normalized labels; same id across modules allowed',()=>{
 assert.ok(parseBusinessConfiguration(config));assert.equal(parseBusinessConfiguration({...config,modules:[config.modules[0],config.modules[0]]}),null);
 for(const second of [{...field,label:'Autre'},{...field,id:'ref2',label:'REFERENCE INTERNE'}])assert.equal(parseBusinessConfiguration({...config,modules:[{module:'contacts',fields:[field,second]}]}),null);
});
test('bounds, control characters and unsafe identifiers refused',()=>{
 for(const f of [{...field,id:'constructor'},{...field,id:'__proto__'},{...field,id:' x'},{...field,label:'a\n'},{...field,label:'x'.repeat(81)},{...field,label:'\u202eX'}])assert.equal(parseBusinessConfiguration({...config,modules:[{module:'contacts',fields:[f]}]}),null);
 const fields=Array.from({length:MAX_FIELDS_PER_MODULE+1},(_,i)=>({id:'f'+i,label:'Champ '+i,type:'TEXT'}));assert.equal(parseBusinessConfiguration({...config,modules:[{module:'contacts',fields}]}),null);assert.ok(parseBusinessConfiguration({...config,modules:[{module:'contacts',fields:fields.slice(1)}]}));
});
test('library bounds and explicit selection by activity and module',()=>{
 const other={...config,id:'commerce',activity:'TRADE'};const library=[other,config];assert.deepEqual(parseConfigurationLibrary(library),[config,other]);assert.deepEqual(previewBusinessConfiguration(library,'atelier','CRAFT','contacts'),[field]);assert.equal(previewBusinessConfiguration(library,'atelier','TRADE','contacts'),null);assert.equal(previewBusinessConfiguration(library,'inconnu','CRAFT','contacts'),null);assert.equal(previewBusinessConfiguration(library,'atelier','CRAFT','finance'),null);assert.equal(parseConfigurationLibrary([config,config]),null);assert.equal(parseConfigurationLibrary([config,{...config,id:'other',label:'ATELIER'}]),null);assert.equal(parseConfigurationLibrary(Array(MAX_CONFIGURATIONS+1).fill(config)),null);assert.deepEqual(parseConfigurationLibrary([]),[]);
});
