import fs from'node:fs';
const p='dist/manifest.webmanifest',m=JSON.parse(fs.readFileSync(p));m.name='FACTEA';m.short_name='FACTEA';fs.writeFileSync(p,JSON.stringify(m,null,2));const i='dist/index.html';fs.writeFileSync(i,fs.readFileSync(i,'utf8').replace('FACTEA — Reconstruction','FACTEA'));
