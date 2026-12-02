import {build} from 'vite';import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
const out=process.env.DEVICE_OUT,corpus=process.env.CORPUS;assert(out&&corpus&&path.isAbsolute(out)&&!out.startsWith(process.cwd()));
await build({configFile:false,publicDir:false,build:{outDir:out,emptyOutDir:true,rollupOptions:{input:path.resolve('labs/parser360/device.html')}}});
fs.copyFileSync(path.join(out,'labs/parser360/device.html'),path.join(out,'index.html'));fs.rmSync(path.join(out,'labs'),{recursive:true,force:true});
for(const name of ['vendor','ocr'])fs.cpSync(path.resolve('public',name),path.join(out,name),{recursive:true});
const cases=JSON.parse(fs.readFileSync(path.join(corpus,'manifest.json'),'utf8'));const ids=['pdf-00','xlsx-04','docx-00','csv-00','txt-00','bc-0','pdf-06','xlsx-07','photo-0'];const selected=ids.map(id=>{const c=cases.find(x=>x.id===id);assert(c,id);return c});
const dir=path.join(out,'device-fixtures');fs.mkdirSync(dir,{recursive:true});for(const c of selected)if(c.file){assert.equal(c.sourceRoot,'corpus');fs.copyFileSync(path.join(corpus,c.file),path.join(dir,c.file))}fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(selected,null,2));assert(!fs.existsSync(path.join(out,'sw.js')));
