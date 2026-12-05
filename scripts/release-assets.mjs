import fs from'node:fs';
const root=process.argv[2]??'dist',p=root+'/manifest.webmanifest',m=JSON.parse(fs.readFileSync(p));m.name='FACTEA';m.short_name='FACTEA';fs.writeFileSync(p,JSON.stringify(m,null,2));const i=root+'/index.html';fs.writeFileSync(i,fs.readFileSync(i,'utf8').replace('FACTEA — Reconstruction','FACTEA'));
