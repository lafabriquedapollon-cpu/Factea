import fs from'node:fs';import assert from'node:assert/strict';import{analyzeBridgeMessage}from'../../src/domain/bridge.ts';
const out=process.env.PROOF;assert(out);fs.mkdirSync(out,{recursive:true});
const catalog=[{id:'chair',designation:'Chaise',unit:'Pièce'},{id:'cover',designation:'Housse',unit:'Pièce'},{id:'fabric',designation:'Tissu',unit:'Mètre'}];
const cases=[];const add=(id,lang,text,expected,goal='proposal')=>cases.push({id,lang,text,expected,goal});
for(const [i,q,p] of [[0,2,100],[1,30,220],[2,300,1100],[3,5,125.5],[4,7,25],[5,1,17000],[6,12,80],[7,200,260]]){
 add('fr-explicit-'+i,'FR',q+' chaises '+p+' DH HT par pièce',[{id:'chair',quantity:q,unitPriceHT:p}]);
 add('fr-basis-'+i,'FR',q+' chaises a '+p+' dirhams',[{id:'chair',quantity:q,quotedAmount:p,unitPriceHT:null}],'clarify-basis');
 add('fr-multi-'+i,'FR',q+' chaises '+p+' DH HT par pièce et 3 housses 50 DH HT par pièce',[{id:'chair',quantity:q,unitPriceHT:p},{id:'cover',quantity:3,unitPriceHT:50}]);
 add('darija-multi-'+i,'DAR_LATN','3afak '+q+' chaises b '+p+' dh HT l piece, w 3 housses b 50 dh HT l piece',[{id:'chair',quantity:q,unitPriceHT:p},{id:'cover',quantity:3,unitPriceHT:50}]);
}
for(const [i,txt,expected] of [
 [0,'deux chaises à cent dirhams hors taxe pièce',[{id:'chair',quantity:2,unitPriceHT:100}]],
 [1,'trois housses à cinquante dirhams HT chacune',[{id:'cover',quantity:3,unitPriceHT:50}]],
 [2,'dix mètres de tissu à cent vingt dirhams HT le mètre',[{id:'fabric',quantity:10,unitPriceHT:120}]],
 [3,'deux chaises à cent dirhams HT et trois housses à cinquante dirhams HT',[{id:'chair',quantity:2,unitPriceHT:100},{id:'cover',quantity:3,unitPriceHT:50}]],
 [4,'3afak jouj chaises b miya dirham HT l piece',[{id:'chair',quantity:2,unitPriceHT:100}]],
 [5,'bghit tlata housses b khamsin dirham HT l piece',[{id:'cover',quantity:3,unitPriceHT:50}]],
 [6,'عافاك جوج chaises بمية درهم HT للقطعة',[{id:'chair',quantity:2,unitPriceHT:100}]],
 [7,'بغيت ثلاثة housses بخمسين درهم HT للقطعة',[{id:'cover',quantity:3,unitPriceHT:50}]]
])add('spoken-'+i,i<4?'FR':i<6?'DAR_LATN':'DAR_AR',txt,expected);
for(const [id,txt] of [
 ['negation','pas 2 chaises mais 3 chaises'],['range','entre 2 et 3 chaises'],['alternative','2 chaises ou 3 housses'],['currency','2 chaises 100 EUR HT par pièce'],['ttc','2 chaises 120 DH TTC par pièce'],['total','2 chaises 200 DH HT total'],['discount','2 chaises 100 DH HT par pièce remise 10 %'],['deposit','2 chaises 100 DH HT par pièce acompte 30 %'],['grouped','2 000 chaises 100 DH HT par pièce'],['negative','-2 chaises 100 DH HT par pièce'],['unknown','5 fauteuils a 400 dh'],['correction','2 chaises finalement 3 chaises'],['multiline','2 chaises\n100 DH HT par pièce'],['ar-negation','ما بغيتش 2 chaises 100 DH HT par pièce'],['dar-negation','ma bghit 2 chaises 100 DH HT par pièce'],['conflict','2 chaises 100 DH HT par mètre']
])add('ambiguity-'+id,id==='ar-negation'?'DAR_AR':id==='dar-negation'?'DAR_LATN':'FR',txt,[],'review');
assert.equal(cases.length,56);
const rows=cases.map(c=>{const a=analyzeBridgeMessage(c.text,catalog);const observed=a.ok?{candidateIds:a.candidates.map(x=>x.articleId),quantity:a.quantity,unitPriceHT:a.unitPriceHT,literal:a.literal,requiresConfirmation:a.requiresConfirmation}:null;const e=c.expected[0];let exact=false;if(c.goal==='proposal'&&c.expected.length===1&&observed)exact=observed.candidateIds.length===1&&observed.candidateIds[0]===e.id&&observed.quantity===e.quantity&&observed.unitPriceHT===e.unitPriceHT;if(c.goal==='clarify-basis'&&observed)exact=observed.candidateIds.includes(e.id)&&observed.literal?.quantity===e.quantity&&observed.literal?.quotedAmount===e.quotedAmount&&observed.unitPriceHT===null;
 const riskySuggestion=c.goal==='review'&&observed!==null&&observed.unitPriceHT!==null;
 return{...c,observed,exact,riskySuggestion,confirmationRetained:!a.ok||a.requiresConfirmation===true}});
const summary={count:rows.length,proposal:rows.filter(x=>x.goal==='proposal').length,proposalExact:rows.filter(x=>x.goal==='proposal'&&x.exact).length,clarifyBasis:rows.filter(x=>x.goal==='clarify-basis').length,clarifyBasisExact:rows.filter(x=>x.goal==='clarify-basis'&&x.exact).length,review:rows.filter(x=>x.goal==='review').length,riskyPriceSuggestions:rows.filter(x=>x.riskySuggestion).map(x=>x.id),confirmationRetained:rows.every(x=>x.confirmationRetained),scope:'synthetic transcript-level Bridge baseline; no ASR, no automatic draft or persistence',productQualified:false};
fs.writeFileSync(out+'/messages.json',JSON.stringify({summary,rows},null,2));console.log('P360_MESSAGE_BASELINE',JSON.stringify(summary));assert(summary.confirmationRetained);assert(rows.some(x=>x.exact));assert(rows.some(x=>!x.exact));