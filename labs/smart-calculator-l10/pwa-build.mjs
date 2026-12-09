// Never a deployment or a production entrypoint. Generate only into a fresh local directory.
import {build} from 'vite';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdtemp,rename,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
export async function buildScPwa(){
 const dir=await mkdtemp(join(tmpdir(),'factea-sc-pwa-qualification-'));
 process.env.VITE_FACTEA_SC_QUAL_ORIGIN='http://127.0.0.1:4189';
 execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--project','labs/smart-calculator-l10/tsconfig.pwa.json'],{stdio:'inherit'});
 await build({mode:'sc-qualification',build:{outDir:dir,emptyOutDir:true,rollupOptions:{input:fileURLToPath(new URL('./pwa.html',import.meta.url))}},logLevel:'error'});
 await rename(resolve(dir,'labs/smart-calculator-l10/pwa.html'),resolve(dir,'index.html'));
 const manifestPath=resolve(dir,'manifest.webmanifest'),manifest=JSON.parse(await readFile(manifestPath,'utf8'));
 await writeFile(manifestPath,JSON.stringify({...manifest,name:'FACTEA SC Qualification locale',short_name:'SC QA',id:'/',start_url:'/',scope:'/'}));
 execFileSync(process.execPath,['scripts/verify-vendor.mjs'],{stdio:'inherit'});
 execFileSync(process.execPath,['scripts/build-sw.mjs',dir],{stdio:'inherit'});
 return dir;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log('SC_PWA_BUILD '+await buildScPwa());
