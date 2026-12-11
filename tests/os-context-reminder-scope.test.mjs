import test from 'node:test';import assert from 'node:assert/strict';
import {emptyReminderRegistry,applyReminderCommand,assertReminderScope,scopedReminderRows} from '../src/domain/osReminderRegistry.ts';
const createdAt='2025-01-01T00:00:00.000Z',at='2026-12-11T12:00:00.000Z',today='2026-12-11',scope={kind:'CONTACT',id:'a',createdAt},b={kind:'CONTACT',id:'b',createdAt},key=t=>JSON.stringify([t.kind,t.id]);
const ids=new Map([[key(scope),createdAt],[key(b),createdAt]]),objects=new Map([scope,b].map(t=>[key(t),{ref:{kind:t.kind,id:t.id},label:t.id,contactId:t.id,projectId:null,archived:false}]));
const cmd={kind:'CREATE',id:'r1',target:{kind:'CONTACT',id:'a'},delay:{kind:'WEEK'},reason:'a'};
const s=applyReminderCommand(emptyReminderRegistry(),0,cmd,objects,ids,today,at);
test('OS04C1 exact contextual ownership for create and existing commands',()=>{assert.doesNotThrow(()=>assertReminderScope(s,scope,cmd,ids));assert.throws(()=>assertReminderScope(s,b,cmd,ids));assert.doesNotThrow(()=>assertReminderScope(s,scope,{kind:'DONE',id:'r1'},ids));assert.throws(()=>assertReminderScope(s,b,{kind:'DONE',id:'r1'},ids));assert.equal(scopedReminderRows(s,b).length,0);assert.equal(scopedReminderRows(s,scope).length,1)});
test('OS04C1 replacement identity does not rebind or mutate old reminders',()=>{const replaced={...scope,createdAt:at};assert.equal(scopedReminderRows(s,replaced).length,0);assert.throws(()=>assertReminderScope(s,scope,cmd,new Map([[key(scope),at]])));assert.throws(()=>assertReminderScope(s,replaced,{kind:'CANCEL',id:'r1'},new Map([[key(scope),at]])))});
