import assert from'node:assert/strict';import fs from'node:fs';import{proposeMessage}from'./natural-message.mjs';
const catalog=[{id:'chair',designation:'Chaise',unit:'Pièce'},{id:'cover',designation:'Housse',unit:'Pièce'},{id:'fabric',designation:'Tissu',unit:'Mètre'}];
const cases=[];const add=(id,lang,text,expected,goal='PROPOSAL')=>cases.push({id,lang,text,expected,goal});
for(const [i,q,p] of [[0,2,100],[1,30,220],[2,300,1100],[3,5,125.5],[4,7,25],[5,1,17000],[6,12,80],[7,200,260]]){
 add('fr-explicit-'+i,'FR',q+' chaises '+p+' DH HT par pièce',[{id:'chair',quantity:q,unitPriceHT:p}]);
 add('fr-basis-'+i,'FR',q+' chaises a '+p+' dirhams',[{id:'chair',quantity:q,unitPriceHT:null}],'CLARIFY_BASIS');
 add('fr-multi-'+i,'FR',q+' chaises '+p+' DH HT par pièce et 3 housses 50 DH HT par pièce',[{id:'chair',quantity:q,unitPriceHT:p},{id:'cover',quantity:3,unitPriceHT:50}]);
 add('darija-multi-'+i,'DAR_LATN','3afak '+q+' chaises b '+p+' dh HT l piece, w 3 housses b 50 dh HT l piece',[{id:'chair',quantity:q,unitPriceHT:p},{id:'cover',quantity:3,unitPriceHT:50}]);
}
for(const [i,txt,id,q,p]of [[0,'deux chaises à cent dirhams hors taxe pièce','chair',2,100],[1,'trois housses à cinquante dirhams HT chacune','cover',3,50],[2,'dix mètres de tissu à cent vingt dirhams HT le mètre','fabric',10,120],[4,'3afak jouj chaises b miya dirham HT l piece','chair',2,100],[5,'bghit tlata housses b khamsin dirham HT l piece','cover',3,50],[6,'عافاك جوج chaises بمية درهم HT للقطعة','chair',2,100],[7,'بغيت ثلاثة housses بخمسين درهم HT للقطعة','cover',3,50]])add('spoken-'+i,i<4?'FR':i<6?'DAR_LATN':'DAR_AR',txt,[{id,quantity:q,unitPriceHT:p}]);
// Correction to an unsafe legacy benchmark expectation: this transcript lacks an explicit unit-price basis for both articles.
add('spoken-3','FR','deux chaises à cent dirhams HT et trois housses à cinquante dirhams HT',[{id:'chair',quantity:2,unitPriceHT:null},{id:'cover',quantity:3,unitPriceHT:null}],'CLARIFY_BASIS');
for(const [id,txt]of [['negation','pas 2 chaises mais 3 chaises'],['range','entre 2 et 3 chaises'],['alternative','2 chaises ou 3 housses'],['currency','2 chaises 100 EUR HT par pièce'],['ttc','2 chaises 120 DH TTC par pièce'],['total','2 chaises 200 DH HT total'],['discount','2 chaises 100 DH HT par pièce remise 10 %'],['deposit','2 chaises 100 DH HT par pièce acompte 30 %'],['grouped','2 000 chaises 100 DH HT par pièce'],['negative','-2 chaises 100 DH HT par pièce'],['unknown','5 fauteuils a 400 dh'],['correction','2 chaises finalement 3 chaises'],['multiline','2 chaises\n100 DH HT par pièce'],['ar-negation','ما بغيتش 2 chaises 100 DH HT par pièce'],['dar-negation','ma bghit 2 chaises 100 DH HT par pièce'],['conflict','2 chaises 100 DH HT par mètre']])add('ambiguity-'+id,'mixed',txt,[],'REVIEW_REQUIRED');
assert.equal(cases.length,56);
const extra=[
 ['decimal-comma','2 chaises 125,50 DH HT par pièce',[{id:'chair',quantity:2,unitPriceHT:125.5}],'PROPOSAL'],
 ['decimal-qty','2,5 mètres de tissu 90 DH HT par mètre',[{id:'fabric',quantity:2.5,unitPriceHT:90}],'PROPOSAL'],
 ['semicolon','2 chaises 100 DH HT par pièce; 3 housses 50 DH HT par pièce',[{id:'chair',quantity:2,unitPriceHT:100},{id:'cover',quantity:3,unitPriceHT:50}],'PROPOSAL'],
 ['missing-ht','2 chaises 100 DH par pièce',[{id:'chair',quantity:2,unitPriceHT:null}],'CLARIFY_BASIS'],
 ['no-price','2 chaises',[],'REVIEW_REQUIRED'],
 ['unsupported-tail','2 chaises 100 DH HT par pièce livraison gratuite',[],'REVIEW_REQUIRED'],
 ['unsupported-second','2 chaises 100 DH HT par pièce et un fauteuil',[],'REVIEW_REQUIRED'],
 ['arabic-negation-prefix','مابغيتش 2 chaises 100 DH HT par pièce',[],'REVIEW_REQUIRED'],
 ['zero-qty','0 chaises 100 DH HT par pièce',[],'REVIEW_REQUIRED'],
 ['unsupported-currency-tail','2 chaises 100 DH HT par pièce USD',[],'REVIEW_REQUIRED'],
 ['ambiguous-unit','2 mètres de chaises 100 DH HT par pièce',[],'REVIEW_REQUIRED'],
 ['arabic-multi','عافاك جوج chaises بمية درهم HT للقطعة و ثلاثة housses بخمسين درهم HT للقطعة',[{id:'chair',quantity:2,unitPriceHT:100},{id:'cover',quantity:3,unitPriceHT:50}],'PROPOSAL']
];for(const [id,txt,e,goal]of extra)add('extra-'+id,'mixed',txt,e,goal);
const results=cases.map(c=>{const p=proposeMessage(c.text,catalog),actual=p.lines.map(({id,quantity,unitPriceHT})=>({id,quantity,unitPriceHT}));const exact=p.status===c.goal&&JSON.stringify(actual)===JSON.stringify(c.expected)&&p.requiresConfirmation===true&&p.lines.every(x=>x.vatRate===null);console.log('P360_NATURAL_CASE',c.id,exact?'PASS':'FAIL',p.status,JSON.stringify(actual));return{...c,actual,status:p.status,exact,requiresConfirmation:p.requiresConfirmation}});
const ambiguity=proposeMessage('2 chaises 100 DH HT par pièce',[...catalog,{id:'different',designation:'Chaises',unit:'Pièce'}]);assert.equal(ambiguity.status,'REVIEW_REQUIRED');
const summary={cases:results.length,exact:results.filter(r=>r.exact).length,legacyExact:results.slice(0,56).filter(r=>r.exact).length,newExact:results.slice(56).filter(r=>r.exact).length,proposals:results.filter(r=>r.goal==='PROPOSAL').length,clarifications:results.filter(r=>r.goal==='CLARIFY_BASIS').length,reviews:results.filter(r=>r.goal==='REVIEW_REQUIRED').length,unsafe:results.filter(r=>r.goal==='REVIEW_REQUIRED'&&r.actual.length||r.goal==='CLARIFY_BASIS'&&r.actual.some(l=>l.unitPriceHT!==null)).map(r=>r.id),scope:'bounded synthetic FR/Darija transcript grammar, no ASR, no draft, VAT unknown'};
if(process.env.PROOF)fs.writeFileSync(process.env.PROOF,JSON.stringify({summary,results},null,2));console.log('P360_NATURAL_SUMMARY',JSON.stringify(summary));assert.deepEqual(summary.unsafe,[]);assert.equal(summary.exact,results.length);
