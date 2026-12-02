import assert from'node:assert/strict';import{checkMetadata}from'./source-metadata.mjs';
const s=(text,kind='TEXT',tables=[])=>({text,kind,tables});const good='Client\tCLIENT A\nObjet\tOBJET A\nDate\t02/12/2026\nDevise\tMAD\nTotal TTC\t12 MAD';
const cases=[
 ['valid', [s(good)],true],['duplicate-equivalent',[s(good+'\nClient\t client a ')],true],
 ['client-conflict',[s(good+'\nClient\tCLIENT B')],false],['client-alias-conflict',[s(good+'\nDestinataire: CLIENT B')],false],
 ['object-conflict',[s(good+'\nObjet: OTHER')],false],['date-conflict',[s(good+'\nDate: 01/12/2026')],false],['equivalent-date',[s(good+'\nDate: 2026-12-02')],true],
 ['declared-eur',[s(good.replace('Devise\tMAD','Devise\tEUR'))],false],['amount-usd',[s(good+'\nTotal HT\t10 USD')],false],
 ['amount-euro-symbol',[s(good+'\nTotal HT\t10 €')],false],['unknown-explicit-currency',[s(good.replace('Devise\tMAD','Devise\tZZZ'))],false],
 ['word-flat-and-table',[s('Client\n\nCLIENT A\n\nDevise\n\nMAD','WORD',[[['Client','CLIENT A'],['Devise','MAD']]])],true],
 ['word-conflict',[s('Client\n\nCLIENT B\n\nDevise\n\nMAD','WORD',[[['Client','CLIENT A'],['Devise','MAD']]])],false],
 ['office-contradiction',[s(good,'EXCEL',[[['Client','CLIENT B']]])],false],
 ['image-flat-spatial-conflict',[s('Client CLIENT A\nDevise MAD','IMAGE'),s('Client\tCLIENT B\nDevise\tMAD','IMAGE')],false],
 ['image-consistent',[s('Client CLIENT A\nDevise MAD','IMAGE'),s('Client\tCLIENT A\nDevise\tMAD','IMAGE')],true],
 ['no-currency-declaration-legacy',[s('Client\tCLIENT A\nTotal TTC\t12 MAD')],true],
 ['currency-label-in-description',[s(good+'\nBOITE USD\tPiece\t2\t5')],true],
 ['paired-headings',[s('Client\tObjet\nCLIENT A\tOBJET A\nDevise\tMAD')],true]
];for(const[id,input,expected]of cases){assert.equal(checkMetadata(input).ok,expected,id);console.log('P360_METADATA_TEST',id,'PASS')}console.log('P360_METADATA_UNIT '+cases.length+'/19');
