import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPushSchedule,parsePushSchedule,emptyPushPlan,replacePushPlan,claimPushDay} from '../src/domain/osPushSchedule.ts';
const row=(dueDate,patch={})=>({kind:'REMINDER',status:'OPEN',availability:'ACTIVE',dueDate,id:'private-client-id',reason:'private reason',label:'private name',...patch});
const snap=(items,today='2026-12-11')=>({today,items,revision:99,finance:'READY',urgent:0,openReminders:0});
const schedule=(days)=>({version:1,timezone:'Africa/Casablanca',localTime:'09:00',days});
test('explicit opt-in; no schedule without consent',()=>assert.equal(projectPushSchedule(snap([row('2026-12-11')]),false),null));
test('only minimal sorted unique active due days; no overdue, closed, disabled, archived, orphan or invoice',()=>{
 const result=projectPushSchedule(snap([row('2026-12-12'),row('2026-12-11'),row('2026-12-11'),row('2026-12-10'),row('2026-12-13',{status:'DONE'}),row('2026-12-14',{status:'CANCELLED'}),row('2026-12-15',{availability:'ARCHIVED'}),row('2026-12-16',{availability:'ORPHAN'}),row('2026-12-17',{availability:'DISABLED'}),row('2026-12-18',{kind:'INVOICE'})]),true);
 assert.deepEqual(result,schedule(['2026-12-11','2026-12-12']));
 assert.ok(!JSON.stringify(result).includes('private'));
});
test('strict wire format, dates, order, no extra fields',()=>{
 for(const raw of [null,{},schedule(['2026-02-29']),schedule(['2026-12-12','2026-12-11']),schedule(['2026-12-11','2026-12-11']),{...schedule([]),client:'private'},{...schedule([]),timezone:'UTC'},{...schedule([]),localTime:'10:00'},schedule(Array(10001).fill('2026-12-11'))])assert.throws(()=>parsePushSchedule(raw));
 assert.deepEqual(parsePushSchedule(schedule(['2028-02-29'])),schedule(['2028-02-29']));
 assert.throws(()=>projectPushSchedule(snap([row('2026-02-30')]),true));
});
test('replace and revoke atomically, stale revisions refused',()=>{
 const first=replacePushPlan(emptyPushPlan(),0,schedule(['2026-12-11']));
 assert.throws(()=>replacePushPlan(first,0,null));
 const second=replacePushPlan(first,1,schedule(['2026-12-12']));
 assert.equal(claimPushDay(second,2,new Date('2026-12-11T09:00:00Z')).send,false);
 const revoked=replacePushPlan(second,2,null);
 assert.equal(claimPushDay(revoked,3,new Date('2026-12-12T09:00:00Z')).send,false);
});
test('Morocco civil time, one claim per day across repeat, stale write, revoke and reenable',()=>{
 let p=replacePushPlan(emptyPushPlan(),0,schedule(['2026-12-11','2026-12-12']));
 assert.equal(claimPushDay(p,1,new Date('2026-12-11T07:59:00Z')).send,false);
 const first=claimPushDay(p,1,new Date('2026-12-11T08:00:00Z'));assert.equal(first.send,true);p=first.state;
 assert.throws(()=>claimPushDay(p,1,new Date('2026-12-11T08:01:00Z')));
 assert.equal(claimPushDay(p,2,new Date('2026-12-11T09:00:00Z')).send,false);
 p=replacePushPlan(p,2,null);p=replacePushPlan(p,3,schedule(['2026-12-11','2026-12-12']));
 assert.equal(claimPushDay(p,4,new Date('2026-12-11T10:00:00Z')).send,false);
 assert.equal(claimPushDay(p,4,new Date('2026-12-12T08:00:00Z')).send,true);
});
test('expired day not replayed; invalid clock refused',()=>{
 const p=replacePushPlan(emptyPushPlan(),0,schedule(['2026-12-11']));
 assert.equal(claimPushDay(p,1,new Date('2026-12-12T09:00:00Z')).send,false);
 assert.throws(()=>claimPushDay(p,1,new Date(NaN)));
});
test('time-zone offset is derived from IANA, not a fixed UTC+1',()=>{
 const p=replacePushPlan(emptyPushPlan(),0,schedule(['2026-03-01']));
 assert.equal(claimPushDay(p,1,new Date('2026-03-01T08:59:00Z')).send,false);
 assert.equal(claimPushDay(p,1,new Date('2026-03-01T09:00:00Z')).send,true);
});
