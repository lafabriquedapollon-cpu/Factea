import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {calendarDefaults,parseScenarioCalendar} from '../src/domain/smartCalculator/calendar.ts';
import {scheduledScenario,templateValues} from '../src/domain/smartCalculator/demoExamples.ts';
import {evaluateBusiness,sealBusiness,replayBusiness} from '../src/domain/smartCalculator/businessModels.ts';
import {explainBusiness,replayComparison} from '../src/domain/smartCalculator/scenarios.ts';
import {emptySimulationRegistry,mutateSimulationRegistry,parseSimulationRegistry,parseSimulationDraft} from '../src/domain/smartCalculator/registry.ts';
const at='2026-12-07T09:00:00.000Z';
const draft=kind=>({title:'Historique',kind,values:templateValues(kind),price:kind==='TENDER'?'100':'250',favorable:kind==='TENDER'?'110':'275',adverse:kind==='TENDER'?'90':'225',sourceText:''});
const create=d=>mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim1',draft:d});
const validate=r=>mutateSimulationRegistry(r,r.revision,{kind:'VALIDATE',id:'sim1',expectedRevision:r.simulations[0].revision,reviewedAt:at,acknowledged:true});
const scenario=(k,c)=>scheduledScenario(k,draft(k).price,draft(k).values,c,at);
const digest=s=>createHash('sha256').update(s).digest('hex');
const legacyHashes={IMPORT_DISTRIBUTION:'565b2945d9b03268fca77787b01f9d3e78baf0d1ab4a8a5d4d54a8013f42ddca',TENDER:'e681d4ac088090d7bdb79cbba66583382f8c9802bdd626256a94213e85972825'};
for(const k of ['IMPORT_DISTRIBUTION','TENDER']){
 test('P0 '+k+' original replay byte hash and immutable historical version',()=>{
  const old=validate(create(draft(k))),oldWire=old.simulations[0].versions[0].wire;
  assert.equal(digest(oldWire),legacyHashes[k]);assert.equal(Object.hasOwn(old.simulations[0].draft,'calendar'),false);
  const c=calendarDefaults(k);c.dates.sale='2026-12-01';
  const edited=mutateSimulationRegistry(old,2,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...draft(k),calendar:c}});
  const updated=validate(edited),row=updated.simulations[0];assert.equal(row.versions[0].wire,oldWire);assert.equal(row.versions.length,2);
  assert.notEqual(row.versions[1].wire,oldWire);assert.deepEqual(replayComparison(row.versions[1].wire),JSON.parse(row.versions[1].wire).output);
  assert.deepEqual(parseSimulationRegistry(JSON.parse(JSON.stringify(updated))),updated);
  const corrupted=structuredClone(updated);corrupted.simulations[0].versions[1].draft.calendar.dates.sale='2026-12-21';
  assert.throws(()=>parseSimulationRegistry(corrupted),/SC_HISTORY/);
  assert.equal(digest(validate(create(draft(k))).simulations[0].versions[0].wire),legacyHashes[k]);
 });
 test('P0 '+k+' advance payment changes cash only',()=>{
  const c=calendarDefaults(k),a=explainBusiness(scenario(k,c)).totals;c.dates.sale='2026-12-01';
  const b=explainBusiness(scenario(k,c)).totals;
  assert.equal(a.peakAdditionalCashMinor,k==='TENDER'?'125000':'157000');assert.equal(b.peakAdditionalCashMinor,'0');
  for(const key of ['profitMinor','costMinor','revenueMinor','closingMinor'])assert.equal(a[key],b[key]);
  const s=scenario(k,c);assert.equal(s.cash.start,'2026-12-01');assert.equal(s.cash.end,k==='TENDER'?'2026-12-22':'2026-12-11');replayBusiness(sealBusiness(s));
 });
 test('P0 '+k+' empty calendar persisted but cannot validate, invalid and extra fields rejected',()=>{
  const c=calendarDefaults(k,true),d={...draft(k),calendar:c};
  assert.deepEqual(parseSimulationDraft(d),d);const r=create(d);assert.throws(()=>validate(r),/SC:DATE/);
  assert.throws(()=>parseScenarioCalendar(k,{...c,dates:{...c.dates,sale:'2027-02-29'}}),/SC:DATE/);
  assert.throws(()=>parseScenarioCalendar(k,{...c,dates:{...c.dates,extra:'2027-01-01'}}),/SC:FIELDS/);
  assert.throws(()=>parseScenarioCalendar(k,{...c,version:2}),/SC:CALENDAR_VERSION/);
  assert.throws(()=>parseSimulationDraft({...d,calendar:null}),/SC:OBJECT/);
 });
}
test('P0 import dates cross year, manual fiscal assumptions aligned, no refund implied',()=>{
 const c=calendarDefaults('IMPORT_DISTRIBUTION');c.dates={asOf:'2027-01-02',payment:'2027-01-03',labor:'2027-02-01',sale:'2027-03-02'};
 const s=scenario('IMPORT_DISTRIBUTION',c),r=evaluateBusiness(s);
 assert.equal(s.case.import.asOf,'2027-01-02');assert.equal(s.case.import.paymentDate,'2027-01-03');
 assert.ok(r.import.assumptions.every(a=>a.validFrom==='2027-01-02'&&a.validThrough==='2027-01-02'));
 assert.equal(r.cash.start,'2027-01-03');assert.equal(r.cash.end,'2027-03-02');
 assert.equal(r.cash.rows.filter(x=>x.kind==='VAT_REFUND').length,0);
 assert.equal(r.import.automaticRecoveryCashMinor,'0');assert.equal(r.cash.rows.find(x=>x.id==='lPay').date,'2027-02-01');
});
test('P0 same-day payments conservative and impossible guarantee chronology fails closed',()=>{
 const c=calendarDefaults('TENDER');c.dates.release='2026-12-01';assert.throws(()=>scenario('TENDER',c),/SC:CALENDAR_GUARANTEE/);
 for(const key of Object.keys(c.dates))c.dates[key]='2027-01-01';
 const r=evaluateBusiness(scenario('TENDER',c));
 assert.equal(r.cash.start,'2027-01-01');assert.equal(r.cash.end,'2027-01-01');assert.equal(r.cash.peakAdditionalCashMinor,'125000');assert.equal(r.cash.outstanding[0].minor,'0');
});
