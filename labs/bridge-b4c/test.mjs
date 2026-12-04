import assert from 'node:assert/strict';
import {extract} from './roles.mjs';
const catalog=[{"id":"chair","designation":"Chaise","unit":"Pièce","aliases":["chaise","chaises","korsi","كراسي"]},{"id":"table","designation":"Table","unit":"Pièce","aliases":["table","tables"]}];
const cases=[
  [
    "Devis pour 21 chaises à 351 DH HT / pièce",
    21,
    351,
    null
  ],
  [
    "Chaises 300 en metal et tissu en toile , prix !?",
    300,
    null,
    null
  ],
  [
    "Devis : ١٢ كراسي",
    12,
    null,
    null
  ],
  [
    "Prix unitaire hors taxe 480 MAD pour 9 chaises",
    9,
    480,
    null
  ],
  [
    "9 chaises à 480 MAD TTC",
    9,
    null,
    480
  ],
  [
    "Budget total annoncé 480 MAD pour 9 chaises",
    9,
    null,
    480
  ],
  [
    "Chaises : quantité souhaitée : 11. devis svp",
    11,
    null,
    null
  ],
  [
    "Il nous faudrait 11 chaises",
    11,
    null,
    null
  ],
  [
    "Pour les chaises, il nous en faudrait 11. Tarif ?",
    11,
    null,
    null
  ],
  [
    "11 chaises",
    11,
    null,
    null
  ],
  [
    "3afak taman dyal 13 korsi ?",
    13,
    null,
    null
  ],
  [
    "Devis pour 20 chaises et 4 tables",
    null,
    null,
    null
  ],
  [
    "Devis pour 20 chaises et 4 widgets",
    null,
    null,
    null
  ],
  [
    "Référence 20 chaises, prix ?",
    null,
    null,
    null
  ],
  [
    "Pas 20 chaises",
    null,
    null,
    null
  ],
  [
    "20 chaises à -350 DH HT / pièce",
    null,
    null,
    null
  ],
  [
    "20 chaises à 350 DH HT et TTC / pièce",
    null,
    null,
    null
  ],
  [
    "20 chaises à 350 DH HT total / pièce",
    null,
    null,
    null
  ],
  [
    "20 chaises à 350 EUR",
    null,
    null,
    null
  ],
  [
    "20 chaises à 350 DH et 400 DH",
    null,
    null,
    null
  ],
  [
    "20 chaises 4 mètres",
    null,
    null,
    null
  ],
  [
    "20 chaises code 101",
    null,
    null,
    null
  ],
  [
    "20 chaises disponibles",
    null,
    null,
    null
  ],
  [
    "20 chaises‮",
    null,
    null,
    null
  ],
  [
    "1 200 chaises",
    null,
    null,
    null
  ],
  [
    "0 chaises",
    null,
    null,
    null
  ],
  [
    "20 chaises 350 DH HT",
    20,
    null,
    350
  ],
  [
    "20 chaises vendues 350 DH",
    null,
    null,
    null
  ],
  [
    "20 chaises à 350 DH par pièce TTC",
    20,
    null,
    350
  ],
  [
    "20 chaises 350 DH HT par pièce",
    20,
    350,
    null
  ],
  [
    "20 chaises 350 DH",
    20,
    null,
    350
  ]
];
for(const [msg,q,ht,quote] of cases){const r=extract(msg,catalog);assert.equal(r.prediction.quantity,q,msg);assert.equal(r.prediction.unit_price_ht,ht,msg);assert.equal(r.prediction.quoted_amount,quote,msg);assert.equal(r.prediction.abstain,q===null,msg);}
assert.deepEqual(extract('Chaises 300 en metal et tissu en toile , prix !?',catalog).prediction.attributes,['métal','tissu','toile']);
assert.equal(extract('devis 9 chaises',[...catalog,{...catalog[0],id:'duplicate'}]).prediction.abstain,true);
assert.equal(extract('devis 9 chaises',[{...catalog[0],unit:'Lot'}]).prediction.abstain,true);
console.log('B4C_GUARD_TESTS',cases.length+3);
