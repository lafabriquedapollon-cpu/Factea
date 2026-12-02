import assert from 'node:assert/strict';import {normalizeExcelMoney} from './excel-money.mjs';
const table=[['Client','EXAMPLE'],['Objet','TEST'],['Date','2026-12-02'],['Devise','MAD'],['Reference','Designation','Unite','Qte','PU HT','TVA %','Total HT'],['2,999.99','Article 1,234.50','Piece','3','875.50','20','2,626.50'],['','','','','','Total HT','2,626.50'],['','','','','','Total TVA','525.30'],['','','','','','Total TTC','3,151.80']];
const source=(t=table,kind='EXCEL')=>({kind,text:t.map(r=>r.join(' | ')).join('\n').trim(),tables:[t],warnings:[]});
const original=source(),a=normalizeExcelMoney(original);
assert.equal(a.changes.length,3);assert.equal(a.source.tables[0][5][6],'2626.50');assert.equal(a.source.tables[0][5][0],'2,999.99');assert.equal(a.source.tables[0][5][1],'Article 1,234.50');assert.equal(original.tables[0][5][6],'2,626.50');
assert.equal(normalizeExcelMoney(source(table,'PDF')).changes.length,0);
assert.equal(normalizeExcelMoney({...original,text:original.text+'\nClient | DIFFERENT'}).changes.length,0);
for(const v of ['1,234','12,34.00','1.234,50','1,234.000','1,234.50 EUR','-1,234.50']){
 const t=structuredClone(table);t[5][6]=v;const n=normalizeExcelMoney(source(t));assert.equal(n.source.tables[0][5][6],v);
}
const t=structuredClone(table);t[5][3]='1,234.50';assert.equal(normalizeExcelMoney(source(t)).source.tables[0][5][3],'1,234.50');
console.log('P360_EXCEL_MONEY_UNIT PASS (scope, preservation, ambiguous and unsupported representations)');
