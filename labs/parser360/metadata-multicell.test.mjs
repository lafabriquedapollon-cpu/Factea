import assert from'node:assert/strict';import{checkMetadata}from'./source-metadata.mjs';import{routeDocument}from'./route-document.mjs';import*as Q from'../../src/import/quote.ts';import{calculate}from'../../src/domain/finance.ts';
const L={...Q,calculate},base=[["Client","CLIENT A"],["Objet","LOT TEST"],["Date","02/12/2026"],["Devise","MAD"],["Designation","Unite","Quantite","PU HT","Total HT","TVA %"],["TABLE","Piece","2","100","200","20"],["Total HT","200 MAD"],["Total TVA","40 MAD"],["Total TTC","240 MAD"]];
const variants=[
["row-client-conflict",[["Client","CLIENT A","Client","CLIENT B"],...base.slice(1)],false],
["row-currency-conflict",[["Client","CLIENT A","Devise","EUR"],...base.slice(1)],false],
["row-object-conflict",[...base.slice(0,1),["Objet","LOT TEST","Objet","OTHER"],...base.slice(2)],false],
["row-date-conflict",[...base.slice(0,2),["Date","02/12/2026","Date","01/12/2026"],...base.slice(3)],false],
["row-currency-equivalent",[["Client","CLIENT A","Devise","DH"],...base.slice(1)],true],
["other-currency-amount",[...base,["Acompte","15 JPY"]],false],
["explicit-unrecognized-currency",[...base.slice(0,3),["Devise","JPY"],...base.slice(4)],false],
["currency-next-to-note",[...base,["Note","Devise","USD"]],false],
["two-identical-client-labels",[["Client","CLIENT A","Client","CLIENT A"],...base.slice(1)],true],
["document-note",[...base,["Note","Prix en MAD"]],true]
];
for(const[id,rows,expected]of variants){const source={kind:'TEXT',name:'synthetic.txt',text:rows.map(x=>x.join('\t')).join('\n'),tables:[],warnings:[]};assert.equal(checkMetadata([source]).ok,expected,id);if(!expected){const result=routeDocument(source,null,null,L);assert.equal(result.accepted,false,id);assert.equal(result.route,'metadata-conflict',id)}console.log('P360_MULTICELL_TEST',id,'PASS')}console.log('P360_MULTICELL_UNIT '+variants.length+'/10');
