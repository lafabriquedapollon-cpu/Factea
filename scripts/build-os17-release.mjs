import {build} from 'vite';
import {execFileSync} from 'node:child_process';
import {rename,readFile,writeFile} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
const target=resolve(process.argv[2]??'dist'),pin=process.env.VITE_FACTEA_OS_QUAL_ORIGIN;
if(!['https://facture-pwa.vercel.app','http://127.0.0.1:4193'].includes(pin))throw Error('Exact FACTEA OS17 release origin required');
if(target!==resolve('dist')&&!basename(target).startsWith('factea-os17-app-'))throw Error('OS17 release build path required');
const run=(args,env=process.env)=>execFileSync(process.execPath,args,{stdio:'inherit',env});
// Reuse the commercial DB13–16 recovery path, but hand off at DB16; never mount DB16 App from this legacy entry.
run(['scripts/build-sc-release.mjs',target],{...process.env,VITE_FACTEA_SC_RELEASE_ORIGIN:pin,VITE_FACTEA_SC_HANDOFF_OS17:'1'});
await rename(resolve(target,'index.html'),resolve(target,'legacy-v15.html'));
await rename(resolve(target,'secours.html'),resolve(target,'secours-v15.html'));
await build({mode:'os17-commercial-release',build:{outDir:target,emptyOutDir:false,rollupOptions:{input:resolve('os17-app.html')}}});
await rename(resolve(target,'os17-app.html'),resolve(target,'index.html'));
const denied=new Set(['archiveRepository.ts','osBusinessLabRepository.ts','osQualificationGate.ts','simulationLabRepository.ts','archiveLabRepository.ts','App.tsx','Os17EntryGate.tsx','Os17BackupPanel.tsx']);
await build({mode:'os17-commercial-rescue-release',publicDir:false,plugins:[{name:'os17-release-rescue-no-writer',generateBundle(_o,b){const ids=Object.values(b).filter(c=>c.type==='chunk').flatMap(c=>Object.keys(c.modules));if(!ids.length||ids.some(id=>denied.has(basename(id))))throw Error('Writer in rescue');console.log('OS17_RELEASE_RESCUE_GRAPH_OK '+ids.length)}}],build:{outDir:target,emptyOutDir:false,rollupOptions:{input:resolve('os17-secours.html'),output:{manualChunks:undefined}}}});
await rename(resolve(target,'os17-secours.html'),resolve(target,'secours.html'));
const html=resolve(target,'index.html');await writeFile(html,(await readFile(html,'utf8')).replace('FACTEA OS17 Qualification','FACTEA OS'));
run(['scripts/release-assets.mjs',target]);
const push=process.env.VITE_FACTEA_PUSH_ENABLED==='1';
if(push){
 const host=process.env.VITE_FACTEA_PUSH_ORIGIN??'',key=process.env.VITE_FACTEA_PUSH_PUBLIC_KEY??'',lab=process.env.VITE_FACTEA_PUSH_LAB==='1';
 if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host)||! /^[A-Za-z0-9_-]{87}$/.test(key)||Buffer.from(key,'base64url').length!==65||Buffer.from(key,'base64url')[0]!==4)throw Error('Exact Push configuration required');
 if(lab?(pin!=='http://127.0.0.1:4193'||host!=='https://factea-push-lab.invalid-test.workers.dev'):(pin!=='https://facture-pwa.vercel.app'||host==='https://factea-push-lab.invalid-test.workers.dev'))throw Error('Push origin fence');
}
run(['scripts/build-sw.mjs',target,...(push?['--os04h-push']:[])]);
