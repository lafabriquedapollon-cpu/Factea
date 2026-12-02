import assert from 'node:assert/strict';import{normalizeCommercialLabels,evaluateSemantic}from'./semantic-ocr.mjs';import*as Q from'../../src/import/quote.ts';import{calculate}from'../../src/domain/finance.ts';
const L={...Q,calculate};const h=['Designation','Unite','Quantite','Prix unitaire HTPrix total HT','TVA%','Remise%'];const a=['FAUTEUIL ALPHA','Piece','4','175','700','20','0'];const b=['PANEL BETA','Piece','2','45','90','10','0'];const m=[['Client','CLIENT HOLDOUT'],['Objet','PROJET HOLDOUT'],['Date','01/12/2026'],['Devise','MAD']];const t=[['Montant HT','790'],['Montant TVA','149'],['Montant TTC','939']];
const doc=rows=>({kind:'IMAGE',name:'synthetic.png',text:rows.map(r=>r.join('\t')).join('\n'),tables:[],warnings:[]});const base=[...m,h,a,b,...t];
const variants=[
 ['merged-header',base,true],['space-joined',[...m,h.map(x=>x==='Prix unitaire HTPrix total HT'?'Prix unitaire HT Prix total HT':x),a,b,...t],true],
 ['alternate-order',[...m,['Quantite','Designation','Unite','Prix unitaire HTPrix total HT','TVA%','Remise%'],[a[2],a[0],a[1],...a.slice(3)],[b[2],b[0],b[1],...b.slice(3)],...t],true],
 ['wrong-total',[...base.slice(0,-1),['Montant TTC','939.01']],false],
 ['missing-row',[...m,h,a,...t],false],['wrong-price',[...m,h,a.map((x,i)=>i===3?'176':x),b,...t],false],
 ['unknown-price-basis',[...m,h.map(x=>x==='Prix unitaire HTPrix total HT'?'Prix net Montant Net':x),a,b,...t],false],
 ['duplicate-column',[...m,[...h,'TVA %'],[...a,'20'],[...b,'10'],...t],false],
 ['missing-rate',[...m,h,a.map((x,i)=>i===5?'':x),b,...t],false],
 ['wrong-vat',[...m,h,a.map((x,i)=>i===5?'10':x),b,...t],false],
 ['missing-total',base.slice(0,-1),false],
 ['ambiguous-total',[...base,['Montant TTC','940']],false]
];
for(const [id,rows,expected] of variants){const source=doc(rows),before=source.text.match(/\d+(?:[.,]\d+)?/g),n=normalizeCommercialLabels(source);assert.deepEqual(n.source.text.match(/\d+(?:[.,]\d+)?/g),before,id+' numeric text changed');assert.equal(source.text,doc(rows).text);const x=evaluateSemantic(source,L);assert.equal(x.accepted,expected,id+': '+JSON.stringify(x.issues));if(expected){assert.equal(x.actual.totalHT,790);assert.equal(x.actual.totalVAT,149);assert.equal(x.actual.totalTTC,939);assert.equal(x.actual.lines.length,2);assert.equal(x.actual.lines[0].designation,'FAUTEUIL ALPHA');assert.equal(x.actual.lines[1].designation,'PANEL BETA')}}
const notHeader=doc([['Article libre','Prix unitaire HTPrix total HT'],['Remise%','25'],['Montant HT','inconnu']]);assert.deepEqual(normalizeCommercialLabels(notHeader).changes,[]);console.log('P360_SEMANTIC_HOLDOUT 13/13 (handwritten targeted lab tests, not statistical holdout)');