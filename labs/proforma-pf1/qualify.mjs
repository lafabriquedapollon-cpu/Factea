// PF1 feasibility lab. Never changes tracked src or the release database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const base='cdc6c1541a6034c6d413e62aa82af35e7b5563c5';
assert.equal(execFileSync('git',['rev-parse','HEAD^'],{encoding:'utf8'}).trim(),base);
const scratch=fs.mkdtempSync(path.join(process.cwd(),'pf1-scratch-'));
const report=[];
const test=(name,fn)=>{try{fn();report.push({name,pass:true});console.log('PASS',name)}catch(e){report.push({name,pass:false,error:String(e.stack??e)});console.error('FAIL',name,e)}};
const load=(root,p)=>import(pathToFileURL(path.join(root,'src',p)).href);
const orig=process.cwd();
try{
 const D=await load(orig,'domain/documents.ts'), B=await load(orig,'data/backup.ts');
 const M=await load(orig,'domain/modules.ts'), L=await load(orig,'data/expenseLedger.ts');
 const BS=await load(orig,'data/businessState.ts'), P=await load(orig,'data/projectRegistry.ts');
 const C=await load(orig,'data/costRegistry.ts'), S=await load(orig,'domain/stockValueCommands.ts');
 const K=await load(orig,'domain/contracts.ts');
 const company={...D.defaultCompany(2026),name:'Atlas',address:'Rabat'};
 company.numberingBaseline.lastUsed.FACTURE=17;
 company.numberingPrefixes.DEVIS='PF'; // legitimate pre-existing custom prefix
 const now=new Date('2026-12-01T12:00:00Z');
 const doc={...D.newDocument('DEVIS',20,'',now),client:'Atlas',clientId:'c1',object:'Chaises',status:'FINALIZED',number:'PF-2026-002',finalizedAt:now.toISOString()};
 doc.lines[0]={...doc.lines[0],designation:'Chaises',quantity:30,unitPriceHT:300};
 const client={id:'c1',name:'Atlas',company:'Atlas',address:'Rabat',ice:'',ifNumber:'',phone:'',email:'',usageCount:0,createdAt:now.toISOString(),updatedAt:now.toISOString()};
 const fixtures=Array.from({length:10},(_,i)=>{
   const version=i+1;
   const raw={version,exportedAt:now.toISOString(),company:structuredClone(company),documents:[structuredClone(doc)],clients:[client],catalog:[],counters:[{key:'FACTURE:2026',last:19}]};
   if(version===4)raw.ledger=L.emptyLedger();
   if(version===5)raw.business=BS.emptyBusinessState();
   if(version===6)raw.modules=M.legacyModuleSettings();
   if(version===7)raw.projects=P.readProjectRegistry(undefined,{clients:[client],documents:[doc]});
   if(version===8)raw.costs=C.emptyCostRegistry();
   if(version===9)raw.business={...BS.emptyBusinessState(),valuation:{version:1,baseStockRevision:0,register:S.emptyStockValueRegister()}};
   if(version===10)raw.contracts=K.emptyContractRegistry();
   return raw;
 });
 const legacy=fixtures.map((f,i)=>{let parsed;test('baseline V'+(i+1)+' fixture admitted',()=>{parsed=B.parseBackup(f);assert.deepEqual(parsed.documents,[doc]);assert.equal(parsed.counters.find(c=>c.key==='FACTURE:2026').last,19)});return parsed});
 test('baseline rejects unknown PROFORMA document',()=>assert.throws(()=>B.parseBackup({...fixtures[2],documents:[{...doc,type:'PROFORMA'}]})));
 fs.cpSync(path.join(orig,'src'),path.join(scratch,'src'),{recursive:true});
 function replace(p,from,to){const file=path.join(scratch,'src',p),s=fs.readFileSync(file,'utf8');assert.equal(s.split(from).length,2,'unique anchor '+p+' '+from);fs.writeFileSync(file,s.replace(from,to))}
 replace('domain/types.ts',"['DEVIS','FACTURE','BL','BC']","['DEVIS','FACTURE','BL','BC','PROFORMA']");
 replace('domain/documents.ts',"BL:'BL',BC:'BC'}","BL:'BL',BC:'BC',PROFORMA:'PF'}");
 replace('domain/documents.ts',"DEVIS:0,FACTURE:0,BL:0,BC:0","DEVIS:0,FACTURE:0,BL:0,BC:0,PROFORMA:0");
 replace('domain/documents.ts',"new Set(values).size!==4","new Set(values).size!==DOCUMENT_TYPES.length");
 // Migration experiment only: preserve every existing prefix and baseline; never reset a counter.
 replace('data/backup.ts',"need(DOCUMENT_TYPES.every(t=>str(c.numberingPrefixes[t])",
 "if(!Object.hasOwn(c.numberingPrefixes,'PROFORMA')){const used=new Set(Object.values(c.numberingPrefixes).map(v=>String(v).trim().toUpperCase()));let pf='PF',n=2;while(used.has(pf))pf='PF'+n++;c.numberingPrefixes={...c.numberingPrefixes,PROFORMA:pf};}if(!Object.hasOwn(c.numberingBaseline.lastUsed,'PROFORMA'))c.numberingBaseline={...c.numberingBaseline,lastUsed:{...c.numberingBaseline.lastUsed,PROFORMA:0}};need(DOCUMENT_TYPES.every(t=>str(c.numberingPrefixes[t])");
 replace('data/backup.ts',"DEVIS|FACTURE|BL|BC","DEVIS|FACTURE|BL|BC|PROFORMA");
 // Candidate protection of immutable conditions; input validation is outside this narrow probe.
 replace('data/backup.ts',"'lines','objectMarks','issuerSnapshot'","'lines','objectMarks','issuerSnapshot','proformaTerms'");
 replace('pdf/render.ts',"BC:'BON DE COMMANDE'","BC:'BON DE COMMANDE',PROFORMA:'FACTURE PROFORMA'");
 replace('pdf/render.ts',"ensure(37);const signatureStart=y;","if(d.type==='PROFORMA'){plainBlock('Document proforma - non definitif',left,180,'proforma-notice');if(d.proformaTerms?.remark)plainBlock(d.proformaTerms.remark,left,180,'proforma-remark');}ensure(37);const signatureStart=y;");
 const ND=await load(scratch,'domain/documents.ts'), NB=await load(scratch,'data/backup.ts'), F=await load(scratch,'domain/finance.ts'), DS=await load(scratch,'domain/dashboard.ts'), CM=await load(scratch,'domain/commercial.ts'), PDF=await load(scratch,'pdf/render.ts');
 for(let i=0;i<fixtures.length;i++)test('candidate V'+(i+1)+' migration preserves original fields and counters',()=>{
   assert(legacy[i],'baseline fixture missing');
   const n=NB.parseBackup(fixtures[i]),old=legacy[i];
   assert.equal(n.company.numberingPrefixes.PROFORMA,'PF2');
   assert.equal(n.company.numberingBaseline.lastUsed.PROFORMA,0);
   assert.deepEqual(n.documents,old.documents);
   assert.deepEqual(n.counters.filter(c=>!c.key.startsWith('PROFORMA:')),old.counters);
   const compare=structuredClone(n);delete compare.company.numberingPrefixes.PROFORMA;delete compare.company.numberingBaseline.lastUsed.PROFORMA;compare.counters=compare.counters.filter(c=>!c.key.startsWith('PROFORMA:'));assert.deepEqual(compare,old);
   assert.deepEqual(NB.parseBackup(n),n);
 });
 const migrated=NB.parseBackup(fixtures[2]),pf={...ND.copyDocument(doc,'PROFORMA',true,now),status:'FINALIZED',number:'PF2-2026-001',finalizedAt:now.toISOString(),proformaTerms:{remark:'Avance 30 % - livraison 15 jours'}};
 test('separate numbering retains invoice floor and custom prefix',()=>{assert.equal(ND.nextSequence({...pf,type:'FACTURE'},[doc,pf],19,migrated.company),20);assert.equal(ND.nextSequence(pf,[doc,pf],0,migrated.company),2);assert.equal(ND.formatNumber('PROFORMA',2026,2,migrated.company.numberingPrefixes),'PF2-2026-002')});
 test('candidate rejects duplicate PF prefix',()=>{const c=structuredClone(migrated.company);c.numberingPrefixes.PROFORMA='PF';assert.throws(()=>NB.parseBackup({...fixtures[2],company:c}))});
 test('canonical amounts 9000 HT / 1800 TVA / 10800 TTC',()=>{const t=F.safeCalculatedTotals(pf);assert.equal(t.totalHT,9000);assert.equal(t.totalVAT,1800);assert.equal(t.totalTTC,10800)});
 test('proforma cannot receive payment',()=>assert.throws(()=>ND.applyPayment(pf,{amount:3240,date:pf.date,method:'CASH'},now)));
 test('proforma leaves dashboard and client financial totals unchanged',()=>{assert.deepEqual(DS.dashboardSummary([doc,pf],'ALL','2026-12-02').finance,DS.dashboardSummary([doc],'ALL','2026-12-02').finance);assert.deepEqual(CM.clientAccount([doc,pf],'c1','2026-12-02').finance,CM.clientAccount([doc],'c1','2026-12-02').finance)});
 const invoice=ND.copyDocument(pf,'FACTURE',true,now);
 test('conversion into draft has no payments, new identity and same total',()=>{assert.equal(invoice.sourceDocumentId,pf.id);assert.equal(invoice.status,'DRAFT');assert.equal(invoice.number,'');assert.deepEqual(invoice.payments,[]);assert.equal(invoice.proformaTerms,undefined);assert.notEqual(invoice.id,pf.id);assert.equal(F.calculate(invoice).totalTTC,10800)});
 test('existing commercial graph finds invoice on both direct and indirect paths',()=>{const all=[doc,pf,invoice];assert.deepEqual(CM.conversionCandidates(all,doc.id,'FACTURE').map(x=>x.id),[invoice.id]);assert.deepEqual(CM.conversionCandidates(all,pf.id,'FACTURE').map(x=>x.id),[invoice.id])});
 // Internal schema experiment only: do not use a V3/V10 envelope for new product release.
 const rawPF={...migrated,documents:[doc,pf]};
 test('hypothetical parser preserves PF and its remarks',()=>{const b=NB.parseBackup(rawPF);assert.deepEqual(b.documents,[doc,pf]);assert.equal(b.counters.find(c=>c.key==='PROFORMA:2026').last,1);assert.throws(()=>B.parseBackup(b))});
 test('hypothetical parser rejects PAID or actual payments on PF',()=>{for(const x of [{...pf,status:'PAID'},{...pf,payments:[{id:'p',amount:1,date:pf.date,method:'CASH',note:'',createdAt:now.toISOString()}]}])assert.throws(()=>NB.parseBackup({...rawPF,documents:[doc,x]}))});
 test('restore plan rejects modified finalized proforma terms',()=>{const x=NB.parseBackup({...rawPF,documents:[doc,{...pf,proformaTerms:{remark:'Different'}}]});assert.throws(()=>NB.planBackupRestore([doc,pf],[],undefined,x),/document définitif/);assert(NB.planBackupRestore([doc,pf],[],undefined,NB.parseBackup(rawPF)))});
 for(const theme of ['premium','original'])test('PDF '+theme+' contains title and paginated remark',()=>{const long={...pf,proformaTerms:{remark:('Avance et livraison. ').repeat(400)}};const out=PDF.renderPdf(long,migrated.company,theme);assert(out.pageCount>=2);assert(out.layout.some(x=>x.kind==='proforma-remark'));assert(out.layout.some(x=>x.kind==='proforma-notice'));assert(out.pdf.internal.pages.flat().join('\n').includes('FACTURE PROFORMA'));assert(Buffer.from(out.pdf.output('arraybuffer')).subarray(0,4).toString()==='%PDF')});
}finally{
 fs.rmSync(scratch,{recursive:true,force:true});
 fs.writeFileSync('pf1-report.json',JSON.stringify({base,scope:'isolated partial feasibility; not production migration, not transaction or mobile qualification',results:report},null,2));
 console.log('RESULT',report.filter(x=>x.pass).length,'/',report.length);
}
if(report.some(x=>!x.pass))process.exitCode=1;
