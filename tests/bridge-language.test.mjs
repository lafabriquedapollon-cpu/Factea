import assert from 'node:assert/strict';
import {test} from 'node:test';
import {analyzeBridgeMessage as analyze} from '../src/domain/bridge.ts';
import {PRODUCT_WORDS,MATERIAL_WORDS,extractBridgeRequest} from '../src/domain/bridgeLexicon.ts';
const c=[{id:'chair',designation:'Chaise empilable',unit:'Pièce'},{id:'table',designation:'Table',unit:'Pièce'},{id:'cloth',designation:'Tissu en toile',unit:'Mètre'}];
const accepted=[
 ['Chaises 300 en metal et tissu en toile , prix !?',300,'chaise',['métal','tissu','toile']],
 ['300 chaises en métal et tissu en toile prix ?',300,'chaise',['métal','tissu','toile']],
 ['Bonjour prix pour chaises 25 en acier',25,'chaise',['acier']],
 ['Devis pour 12 tables en bois',12,'table',['bois']],
 ['Salam bghit 8 korsi en velours ch7al taman',8,'chaise',['velours']],
 ['4 fauteuils en cuir, tarif ?',4,'fauteuil',['cuir']],
 ['Canapes 2 en tissu beige devis',2,'canape',['tissu']],
 ['svp prix 9 tabourets en inox',9,'tabouret',['inox']],
 ['20 bureaux en bois',20,'bureau',['bois']],
 ['2 tables en aluminium',2,'table',['aluminium']],
 ['Chaises 18 empilables avec assise en toile',18,'chaise',['toile']],
 ['pouvez vous faire un devis pour 7 coussins en tissu ?',7,'coussin',['tissu']],
 ['banquettes 3 en simili',3,'banquette',['simili']],
 ['rideaux 6 en velours',6,'rideau',['velours']],
 ['tawla 4 en bois prix',4,'table',['bois']],
 ['كراسي 20 en métal prix',20,'chaise',['métal']],
 ['300 chaises',300,'chaise',[]],
 ['chaises 300',300,'chaise',[]],
];
for(const [s,q,article,attributes] of accepted)test('natural '+s,()=>{const r=analyze(s,c);assert(r.ok);assert(r.request,s);assert.equal(r.request.quantity,q);assert.equal(r.request.query,article);assert.deepEqual(r.request.attributes,attributes);assert.equal(r.unitPriceHT,null);assert.equal(r.requiresConfirmation,true)});
test('owner exact case excludes cloth from candidates',()=>{const r=analyze(accepted[0][0],c);assert.equal(r.matchCount,1);assert.equal(r.quantity,300);assert.equal(r.request.intent,'QUOTE_REQUEST');assert.deepEqual(r.request.quantityCandidateIds,['chair']);assert.deepEqual(r.candidates.map(x=>x.articleId),['chair'])});
test('unknown inventory still shows noun and quantity only',()=>{const r=analyze(accepted[0][0],[]);assert.equal(r.quantity,null);assert.equal(r.request.quantity,300);assert.deepEqual(r.request.quantityCandidateIds,[])});
test('two matches only explicit compatible choices',()=>{const r=analyze(accepted[0][0],[...c,{id:'lot',designation:'Chaise par lot',unit:'Lot'},{id:'chair2',designation:'Chaise pliante',unit:'Pièce'}]);assert.equal(r.matchCount,3);assert.equal(r.quantity,null);assert.deepEqual(r.request.quantityCandidateIds,['chair','chair2'])});
const rejected=['300 chaises et tables','chaises 300 ou 200','chaises 300 x 200','chaises 300 cm','chaises 300 dh','300 chaises 1100','300 chaises 20%','chaises -300','chaises +300','chaises 3,5','chaises 0','chaises 30000000','300 chaises sauf','pas 300 chaises','chaises 300 sans dossier','300 chaises livraison demain','reference 300 chaises','chaises 300\nprix','300 chaisettes','300 metal','300 chaises avec fauteuil','300 chaises à 1100 dh','3 tables 2 chaises','chaises 300 USD','300 chaises et 300 chaises','300 chaises en tissu 2'];
for(const s of rejected)test('natural refusal '+s,()=>{const r=analyze(s,c);assert(r.ok);assert.equal(r.request,null);assert.equal(r.unitPriceHT,null)});
test('seed vocabulary deterministic no catalogue mutation',()=>{const b=structuredClone(c);assert.deepEqual(analyze(accepted[0][0],c),analyze(accepted[0][0],c));assert.deepEqual(b,c);assert.equal(PRODUCT_WORDS.length,17);assert.equal(MATERIAL_WORDS.length,14)});

test('known Darija numeric spelling is not a second quantity',()=>{const r=analyze('bghit 8 korsi b 9mach ch7al taman',c);assert.equal(r.request.quantity,8);assert.deepEqual(r.request.attributes,['tissu']);assert.equal(r.unitPriceHT,null)});
test('candidate count truthful and displayed list bounded',()=>{const many=Array.from({length:25},(_,i)=>({id:'c'+i,designation:'Chaise modèle '+i,unit:'Pièce'}));const r=analyze('chaises 300 prix',many);assert.equal(r.matchCount,25);assert.equal(r.candidates.length,20);assert.equal(r.quantity,null)});
