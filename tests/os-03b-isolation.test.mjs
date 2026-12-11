import test from 'node:test';
import assert from 'node:assert/strict';
import {OS_QA_DB,OS_QA_PROJECT,OS_QA_LOOPBACK,osQaScope,osQaDeploymentOrigin} from '../src/data/osQaScope.ts';
import {simulationReleaseScope} from '../src/data/simulationReleaseScope.ts';
const origin='https://factea-osqa-a1b2c3-achraf-benmoussa-s-projects.vercel.app';
for(const mode of ['sc-release','sc-rescue-release'])test('physical QA origin fence '+mode,()=>{
 const v={mode,origin,pin:origin,secure:true,dev:false,project:OS_QA_PROJECT};
 assert.equal(osQaScope(v,mode),true);assert.equal(simulationReleaseScope(v,mode),false);
 assert.equal(osQaScope({...v,origin:OS_QA_LOOPBACK,pin:OS_QA_LOOPBACK},mode),true);
 for(const delta of [{mode:'development'},{mode:'archive-release'},{mode:mode==='sc-release'?'sc-rescue-release':'sc-release'},{dev:true},{secure:false},{project:'facture-pwa'},{project:undefined},{pin:undefined},{pin:origin+'/'}])assert.equal(osQaScope({...v,...delta},mode),false);
 for(const x of ['https://facture-pwa.vercel.app','https://factea-osqa.vercel.app','https://factea-osqa-achraf-benmoussa-s-projects.vercel.app','https://factea-osqa-git-test-achraf-benmoussa-s-projects.vercel.app','https://factea-scqa-a1b2c3-achraf-benmoussa-s-projects.vercel.app','http://127.0.0.1:4194',origin+'.example.com',origin+'/']){assert.equal(osQaScope({...v,origin:x,pin:x},mode),false,x);assert.equal(osQaDeploymentOrigin(x),false,x);}
 assert.equal(OS_QA_DB,'factea-osqa-db16-v1');assert.notEqual(OS_QA_DB,'facture-pwa-production-r9');
});
