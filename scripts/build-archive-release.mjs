import {execFileSync} from 'node:child_process';
import path from 'node:path';
const mode=process.argv[2],target=process.argv[3]??'dist',pin=process.env.VITE_FACTEA_ARCHIVE_ORIGIN;
if(!['archive-release','archive-rescue'].includes(mode))throw Error('Explicit archive mode required');
let url;try{url=new URL(pin)}catch{throw Error('VITE_FACTEA_ARCHIVE_ORIGIN required')}
if(url.origin!==pin||!(url.protocol==='https:'||(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname))))throw Error('Exact secure origin required');
const run=(args)=>execFileSync(process.execPath,args,{stdio:'inherit'});
run(['scripts/verify-vendor.mjs']);run(['node_modules/typescript/bin/tsc','--noEmit']);
run(['node_modules/vite/bin/vite.js','build','--mode',mode,'--outDir',path.resolve(target),'--emptyOutDir']);
run(['scripts/release-assets.mjs',path.resolve(target)]);run(['scripts/build-sw.mjs',path.resolve(target)]);
