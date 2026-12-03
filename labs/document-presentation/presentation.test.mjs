import assert from 'node:assert/strict';
import {presentationPlan} from './presentation.mjs';
const off={"observations":false,"text":"","bank":false,"rib":false,"ice":false,"position":"below","hideDate":false};
const fixture={"id":"demo","type":"FACTURE","status":"FINALIZED","number":"F-2026-001","date":"2026-12-03","lines":[{"quantity":2,"unitPriceHT":100,"vatRate":20}],"payments":[],"issuerSnapshot":{"version":1,"identity":{"bankName":"Banque DEMO","rib":"000000000000000000000001","ice":"000000000000001"}}};
function reject(fn){try{fn();return false}catch{return true}}
const checks=[
["original no options",d=>presentationPlan(d,null)===null],
["checkbox off",d=>presentationPlan(d,{...off,text:'Note non affichée'})===null],
["note below",d=>presentationPlan(d,{...off,observations:true,text:'Paiement par virement.'}).rows[0]==='Paiement par virement.'],
["note above",d=>presentationPlan(d,{...off,observations:true,text:'Livraison complète',position:'above'}).position==='above'],
["multiline preserved",d=>presentationPlan(d,{...off,observations:true,text:'Ligne 1\r\nLigne 2'}).rows[0]==='Ligne 1\nLigne 2'],
["bank snapshot",d=>presentationPlan(d,{...off,bank:true}).rows[0]==='Banque : Banque DEMO'],
["rib snapshot",d=>presentationPlan(d,{...off,rib:true}).rows[0]==='RIB : 000000000000000000000001'],
["ice snapshot",d=>presentationPlan(d,{...off,ice:true}).rows[0]==='ICE : 000000000000001'],
["paid invoice",d=>presentationPlan({...d,status:'PAID'},{...off,bank:true}).label==='COPIE PERSONNALISÉE'],
["BL undated",d=>presentationPlan({...d,type:'BL'},{...off,hideDate:true}).label==='COPIE NON DATÉE - NON JUSTIFICATIVE'],
["invoice date blocked",d=>reject(()=>presentationPlan(d,{...off,hideDate:true}))],
["draft blocked",d=>reject(()=>presentationPlan({...d,status:'DRAFT'},{...off,bank:true}))],
["cancelled blocked",d=>reject(()=>presentationPlan({...d,status:'CANCELLED'},{...off,bank:true}))],
["quote blocked",d=>reject(()=>presentationPlan({...d,type:'DEVIS'},{...off,bank:true}))],
["missing snapshot blocked",d=>reject(()=>presentationPlan({...d,issuerSnapshot:undefined},{...off,bank:true}))],
["empty RIB blocked",d=>reject(()=>presentationPlan({...d,issuerSnapshot:{version:1,identity:{rib:''}}},{...off,rib:true}))],
["empty note blocked",d=>reject(()=>presentationPlan(d,{...off,observations:true,text:'   '}))],
["long note blocked",d=>reject(()=>presentationPlan(d,{...off,observations:true,text:'x'.repeat(1001)}))],
["13 lines blocked",d=>reject(()=>presentationPlan(d,{...off,observations:true,text:Array(13).fill('x').join('\n')}))],
["control chars blocked",d=>reject(()=>presentationPlan(d,{...off,observations:true,text:'A\u0000B'}))],
["unsupported glyph blocked",d=>reject(()=>presentationPlan(d,{...off,observations:true,text:'مرحبا'}))],
["extra financial key blocked",d=>reject(()=>presentationPlan(d,{...off,total:0}))],
["invalid position blocked",d=>reject(()=>presentationPlan(d,{...off,position:'side'}))],
["nonboolean blocked",d=>reject(()=>presentationPlan(d,{...off,bank:'yes'}))],
["number preserved / source not changed",d=>{const before=JSON.stringify(d);presentationPlan(d,{...off,bank:true,rib:true,ice:true,observations:true,text:'À confirmer.'});return JSON.stringify(d)===before}],
["all details sequence",d=>JSON.stringify(presentationPlan(d,{...off,bank:true,rib:true,ice:true,observations:true,text:'Note'}).rows)===JSON.stringify(['Note','Banque : Banque DEMO','RIB : 000000000000000000000001','ICE : 000000000000001'])]
];
for(const [name,fn] of checks)assert.equal(fn(JSON.parse(JSON.stringify(fixture))),true,name);
console.log('DOCUMENT_PRESENTATION_POLICY 26/26');
