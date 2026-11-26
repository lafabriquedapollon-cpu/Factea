const fs=require('fs'),p=require('path');const w='C:/Users/lenovo/FACTEA_Source_Reconstruction_20261126',f=p.join(w,'src/import/reader.ts');let s=fs.readFileSync(f,'utf8');const anchor='async function recognize(';const helper=String.raw`// New source PDF layout: merge adjacent text runs in the same designation column.
// The marker selects geometry only. All financial evidence still passes the strict parser.
function generatedText(items:any[]):string{
 const positions=items.filter(x=>typeof x?.str==='string'&&Array.isArray(x.transform)&&x.str.trim()).map(x=>({text:x.str as string,x:x.transform[4] as number,y:x.transform[5] as number,width:Number(x.width)||0}));
 positions.sort((a,b)=>Math.abs(b.y-a.y)>2?b.y-a.y:a.x-b.x);const rows:(typeof positions)[]=[];
 for(const item of positions){const row=rows.find(r=>Math.abs(r[0].y-item.y)<=2);if(row)row.push(item);else rows.push([item])}
 const merge=(r:typeof positions)=>{let t='',end=0;for(const x of r){if(t&&!/\s$/.test(t)&&!/^\s/.test(x.text)&&x.x-end>.7)t+=' ';t+=x.text;end=x.x+x.width}return t.trim()};
 let table=false;let previous=-1;const out:string[]=[];
 for(const r0 of rows){const r=r0.sort((a,b)=>a.x-b.x),first=r[0].text.trim();
 if(/^(Client|Objet)\s*:$/i.test(first)){table=false;previous=-1;out.push(first+' '+merge(r.slice(1)));continue}
 if(/^DÉSIGNATION$/i.test(first)&&r.some(x=>/^PU HT$/i.test(x.text.trim()))){table=true;previous=-1;out.push(r.map(x=>x.text.trim()).join('\t'));continue}
 if(table&&(/^(Total|Remise globale|Le client|Page\s)/i.test(first))){table=false;previous=-1}
 if(table){const left=r.filter(x=>x.x<80*72/25.4),rest=r.filter(x=>x.x>=80*72/25.4);
 if(left.length&&rest.length===6){out.push([merge(left),...rest.map(x=>x.text.trim())].join('\t'));previous=out.length-1;continue}
 if(left.length&&rest.length===0&&previous>=0){const cells=out[previous].split('\t');cells[0]+=' '+merge(left);out[previous]=cells.join('\t');continue}
 }
 out.push(r.map(x=>x.text.trim()).join('\t'));
 }return out.join('\n');
}
`;if(!s.includes(anchor))throw Error('reader anchor');s=s.replace(anchor,helper+'\n'+anchor);s=s.replace("const doc=await task.promise;if(doc.numPages>40)","const doc=await task.promise;const meta=await doc.getMetadata().catch(()=>null);const ownLayout=meta?.info?.Subject==='FACTEA-RECONSTRUCTION-V1';if(doc.numPages>40)");s=s.replace("const text=positionalText((await page.getTextContent()).items);","const items=(await page.getTextContent()).items;const text=ownLayout?generatedText(items):positionalText(items);");fs.writeFileSync(f,s);console.log('RICH_ROUNDTRIP_GEOMETRY');
