import test from 'node:test';
import assert from 'node:assert/strict';
import {versionPdfFilename,versionPdfPlan} from '../src/domain/versionPdf.ts';
import {newDocument,defaultCompany} from '../src/domain/documents.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {projectLegacyDocumentTimelines} from '../src/domain/documentVersionCompatibility.ts';
test('P2 generated copies have professional filenames, never archive claims',()=>{
 for(const n of ['F-2026-001','D-2026-001','BL-2026-001','BC-2026-001','PF-2026-001']){
  assert.equal(versionPdfFilename(n,1,false),n+'-V1-copie-generee.pdf');
  assert.equal(versionPdfFilename(n,2,true),n+'-V2-archive.pdf');
 }
 assert.equal(versionPdfFilename('F/2026 : 001',3,false),'F_2026___001-V3-copie-generee.pdf');
});
test('P2 historical provenance and diffusion guards unchanged',()=>{
 const company={...defaultCompany(2026),name:'FACTEA FICTIF',address:'Rabat'};
 const doc={...newDocument('FACTURE',20,'',new Date('2026-12-01T12:00:00Z')),id:'pdf-p2-fixture',number:'F-2026-001',status:'FINALIZED',finalizedAt:'2026-12-01T12:00:00.000Z',client:'CLIENT FICTIF',issuerSnapshot:captureIssuer(company)};
 const entry=projectLegacyDocumentTimelines([doc],undefined)[0].versions[0];
 const plan=versionPdfPlan(entry,doc,company);
 assert.equal(plan.unified.reconstruction,true);assert.equal(plan.shareAllowed,true);
 assert.match(plan.provenance,/PDF exact et modèle original inconnus/);
 assert.equal(versionPdfPlan(entry,{...doc,status:'CANCELLED'},company).shareAllowed,false);
 const unknown=structuredClone(entry);unknown.presentation.issuer=null;
 assert.equal(versionPdfPlan(unknown,doc,company).shareAllowed,false);
});
