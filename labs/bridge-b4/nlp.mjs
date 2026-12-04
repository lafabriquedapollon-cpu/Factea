import fs from 'node:fs';import {createRequire} from 'node:module';import {d,time,writeRows} from './shared.mjs';
const require=createRequire(import.meta.url);
const {containerBootstrap}=require('@nlpjs/core'),{Nlp}=require('@nlpjs/nlp'),{LangFr}=require('@nlpjs/lang-fr'),{LangAr}=require('@nlpjs/lang-ar');
const container=await containerBootstrap();
container.use(Nlp);container.use(LangFr);container.use(LangAr);
const manager=container.get('nlp');manager.settings.autoSave=false;manager.settings.forceNER=true;manager.forceNER=true;
manager.addLanguage('fr');manager.addLanguage('ar');
for(const p of d.catalog)for(const lang of ['fr','ar'])manager.addNerRuleOptionTexts(lang,'product',p.id,p.aliases);
// Separate example utterances, no B4 smoke labels or messages used for training.
const train={fr:{quote:['je voudrais un devis','faites une offre commerciale','donnez un tarif','bghit taman','ch7al dyalha','quel prix proposez vous','besoin de commander'],other:['bonjour comment allez vous','où se trouve votre dépôt','merci pour la photo','je souhaite annuler','ne livrez rien','fin kayn magasin']},ar:{quote:['اريد عرض سعر','بغينا الثمن','ممكن طلب شراء','كم سعر هذا المنتج','بغيت نشري','عطيني تمن مناسب'],other:['السلام عليكم','فين المحل','شكرا على الصورة','الغي الطلب','ما بغيت والو','متى تفتحون']}};
for(const [lang,groups] of Object.entries(train))for(const [intent,sentences] of Object.entries(groups))for(const s of sentences)manager.addDocument(lang,s,intent);
await manager.train();
const sanity=await manager.process('fr','devis pour lampe',{}, {forceNER:true});
if(!(sanity.entities??[]).some(e=>e.entity==='product'&&e.option==='lamp'))throw Error('NER wiring smoke failed: '+JSON.stringify(sanity.entities??[]));
const rows=[];
for(const c of d.cases){const lang=c.lang==='ar'?'ar':'fr';const {value:r,ms}=await time(()=>manager.process(lang,c.message,{}, {forceNER:true}));rows.push({id:c.id,mentions:[...new Set((r.entities??[]).filter(e=>e.entity==='product').map(e=>e.option))].sort(),intent:r.intent,score:r.score,entities:r.entities??[],latency_ms:ms})}
writeRows(process.argv[2],rows);console.log('NLPJS_MENTION_SMOKE',rows.length)
