import {execFileSync} from 'node:child_process';
import {build} from 'vite';
import {resolve,basename} from 'node:path';
const pin=process.env.VITE_FACTEA_SC_RELEASE_ORIGIN,target=resolve(process.argv[2]??'dist');
if(!['https://facture-pwa.vercel.app','http://127.0.0.1:4193'].includes(pin))throw Error('Exact FACTEA release origin required');
const run=args=>execFileSync(process.execPath,args,{stdio:'inherit'});
const writerModules=new Set(['archiveRepository.ts','simulationLabRepository.ts','archiveLabRepository.ts','App.tsx']);
run(['scripts/verify-vendor.mjs']);run(['node_modules/typescript/bin/tsc','--noEmit']);
await build({mode:'sc-release',build:{outDir:target,emptyOutDir:true}});
await build({mode:'sc-rescue-release',publicDir:false,plugins:[{name:'independent-rescue',generateBundle(_o,b){
 const ids=Object.values(b).filter(c=>c.type==='chunk').flatMap(c=>Object.keys(c.modules));
 if(ids.some(id=>writerModules.has(basename(id))))throw Error('Writer dependency in rescue');
 console.log('SC_RELEASE_RESCUE_GRAPH_OK '+ids.length);
}}],build:{outDir:target,emptyOutDir:false,rollupOptions:{input:resolve('secours.html'),output:{manualChunks:undefined}}}});
run(['scripts/release-assets.mjs',target]);run(['scripts/build-sw.mjs',target]);
