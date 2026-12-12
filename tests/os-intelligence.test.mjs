import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultInsightRules,parseInsightRules,projectIntelligence,MAX_INSIGHTS} from '../src/domain/osIntelligence.ts';
import {classifyDue} from '../src/domain/treasury.ts';
const today='2026-12-12',rules=defaultInsightRules();
const reminder=(id,dueDate,availability='ACTIVE',status='OPEN')=>({kind:'REMINDER',id,dueDate,availability,status,bucket:status==='OPEN'?classifyDue({date:dueDate,dueDate},today).bucket:null});
const invoice=(id,dueDate,bucket=classifyDue({date:'2026-12-01',dueDate},today).bucket,remainingCents=12345)=>({kind:'INVOICE',id,dueDate,bucket,remainingCents});
const snapshot=(items=[],finance='READY')=>({today,revision:4,items,finance,urgent:0,openReminders:0});
const project=(items,r=rules,finance='READY')=>projectIntelligence(snapshot(items,finance),r);
test('default rules strict schema and no implicit activation',()=>{
 assert.deepEqual(parseInsightRules(rules),rules);
 for(const invalid of [undefined,null,{...rules,version:2},{...rules,horizon:1},{...rules,reminders:1},{...rules,unknown:true}])assert.equal(parseInsightRules(invalid),null);
 assert.deepEqual(project([],undefined),project([],rules));
 assert.deepEqual(projectIntelligence(snapshot(),undefined),{status:'INVALID',reason:'RULES'});
});
test('due rules respect boundaries 0, 7, 30 and never include later',()=>{
 const rows=[reminder('late','2026-12-11'),reminder('today',today),reminder('week','2026-12-19'),reminder('month','2027-01-11'),reminder('later','2027-01-12')];
 assert.deepEqual(project(rows,{...rules,horizon:0}).items.map(x=>x.target.id),['late','today']);
 assert.deepEqual(project(rows).items.map(x=>x.target.id),['late','today','week']);
 assert.deepEqual(project(rows,{...rules,horizon:30}).items.map(x=>x.target.id),['late','today','week','month']);
});
test('closed, archived, disabled and orphaned reminders never become action suggestions',()=>{
 const rows=[reminder('arch',today,'ARCHIVED'),reminder('disabled',today,'DISABLED'),reminder('orphan',today,'ORPHAN'),reminder('done',today,'ACTIVE','DONE'),reminder('cancel',today,'ACTIVE','CANCELLED'),reminder('active',today)];
 assert.deepEqual(project(rows).items.map(x=>x.target.id),['active']);
});
test('financial alerts reuse exact cents and distinguish missing date from overdue',()=>{
 const rows=[invoice('late','2026-12-11'),invoice('undated',''),invoice('invalid','2026-11-30')];
 const r=project(rows);
 assert.equal(r.items[0].remainingCents,12345);assert.equal(r.items[0].priority,'OVERDUE');
 assert.deepEqual(r.items.slice(1).map(x=>[x.code,x.priority,x.dueDate]),[['RECEIVABLE_DATE_INVALID','REVIEW',null],['RECEIVABLE_DATE_MISSING','REVIEW',null]]);
});
test('rules independently disable categories',()=>{
 const rows=[reminder('r',today),invoice('i',today),invoice('u','')];
 assert.deepEqual(project(rows,{...rules,reminders:false,receivables:false,missingDue:false}).items,[]);
 assert.deepEqual(project(rows,{...rules,missingDue:false}).items.map(x=>x.code),['RECEIVABLE_DUE','REMINDER_DUE']);
 assert.deepEqual(project(rows,{...rules,reminders:false,receivables:false}).items.map(x=>x.code),['RECEIVABLE_DATE_MISSING']);
});
test('finance disabled or invalid stays explicit; local reminders still usable',()=>{
 for(const f of ['DISABLED','INVALID']){
  const r=project([reminder('r',today)],rules,f);assert.equal(r.finance,f);assert.equal(r.total,1);
  assert.equal(project([invoice('i',today)],rules,f).status,'INVALID');
 }
});
test('invalid snapshot refuses rather than reports reassuring zero',()=>{
 for(const s of [{...snapshot(),today:'2026-02-30'},{...snapshot(),revision:-1},{...snapshot(),finance:'UNKNOWN'},snapshot([invoice('i',today,'OVERDUE')]),snapshot([invoice('i',today,'TODAY',0)]),snapshot([reminder('a',today),reminder('a',today)])])assert.deepEqual(projectIntelligence(s,rules),{status:'INVALID',reason:'SNAPSHOT'});
});
test('deterministic bounded output, stable tie break, source remains unchanged',()=>{
 const rows=Array.from({length:70},(_,i)=>reminder(String(i).padStart(2,'0'),today));
 const before=JSON.stringify(rows),r=project(rows);
 assert.equal(r.total,70);assert.equal(r.items.length,MAX_INSIGHTS);assert.equal(r.truncated,true);
 assert.deepEqual(r,project([...rows].reverse()));assert.equal(JSON.stringify(rows),before);
 assert.ok(r.items.every(x=>x.basis&&!('reason'in x)&&!('label'in x)));
});

test('charge: 5000 échéances synthétiques, comptage intégral et limite stable',()=>{
 const rows=Array.from({length:5000},(_,i)=>invoice('i'+String(i).padStart(5,'0'),today));
 const before=JSON.stringify(rows),r=project(rows);assert.equal(r.status,'READY');assert.equal(r.total,5000);assert.equal(r.counts.TODAY,5000);assert.equal(r.items.length,MAX_INSIGHTS);assert.equal(r.truncated,true);assert.deepEqual(r,project([...rows].reverse()));assert.equal(JSON.stringify(rows),before);
});
