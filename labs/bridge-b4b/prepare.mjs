import fs from 'node:fs';
import assert from 'node:assert/strict';
const d=JSON.parse(fs.readFileSync('inputs.json','utf8'));
const aliases={
 chair:['chaise','chaises','korsi','koursi','كرسي','كراسي'],
 table:['table','tables','tawla','طاولة','طاولات'],
 armchair:['fauteuil','fauteuils','كرسي بذراعين','كراسي بذراعين'],
 sofa:['canapé','canapés','kanape','كنبة','كنبات'],
 stool:['tabouret','tabourets','مقعد','مقاعد'],
 desk:['bureau','bureaux','مكتب','مكاتب'],
 bench:['banquette','banquettes','مقاعد طويلة'],
 cushion:['coussin','coussins','وسادة','وسائد'],
 bed:['lit','lits','سرير','أسرة'],
 cabinet:['armoire','armoires','خزانة','خزائن'],
 lamp:['luminaire','luminaires','lampe','lampes','مصباح','مصابيح'],
 curtain:['rideau','rideaux','ستارة','ستائر']
};
assert.equal(d.cases.length,300);
assert.equal(new Set(d.cases.map(c=>c.id)).size,300);
assert.equal(d.catalog.length,12);
const catalog=d.catalog.map(p=>({...p,aliases:[...new Set([p.designation,...aliases[p.id]])]}));
const cases=d.cases.map(({id,message})=>({id,message,lang:/\p{Script=Arabic}/u.test(message)?'ar':'fr'}));
fs.writeFileSync('engine-inputs.json',JSON.stringify({catalog,cases},null,2)+'\n');
console.log('B4B_INPUTS',cases.length,catalog.length);
