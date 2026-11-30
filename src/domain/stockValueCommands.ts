import {parseStock,STOCK_MAX_MOVEMENTS,STOCK_MAX_QUANTITY} from './stock.ts';
import type {StockLedger,StockCommand} from './stock.ts';
import {parseBusinessProfile,validateBusinessStock,classificationOf,applyProfiledStockCommand} from './businessProfile.ts';
import {validDate} from './documents.ts';
import {replayValuation} from './stockValuation.ts';
import type {ValuationCertainty,ValuationEvent} from './stockValuation.ts';
import type {CatalogItem} from './types.ts';
export type CostPart={id:string;reference:string;amountCents:number;certainty:ValuationCertainty};
export type DirectCost=CostPart&{category:'FREIGHT'|'DUTY'|'OTHER_DIRECT'};
export type ReceiptProof={kind:'UNKNOWN';reason:string}|{kind:'KNOWN';goods:CostPart;direct:DirectCost[];reason:string};
export type CheckpointProof={totalCents:number;certainty:ValuationCertainty;reference:string;reason:string};
type RecordBase={id:string;stockRevision:number;recordedOn:string};
export type DeliveryLink={documentId:string;lineId:string;documentNumber:string;documentDate:string;designation:string;articleId:string;unit:string;lineQuantityMilli:number;quantityMilli:number};
export type StockValueRecord=(RecordBase&{kind:'RECEIPT';movementId:string;proof:ReceiptProof})|(RecordBase&{kind:'CHECKPOINT';articleId:string;quantityMilli:number;proof:CheckpointProof})|(RecordBase&{kind:'REVERSAL';movementId:string;reversesId:string;reason:string})|(RecordBase&{kind:'DELIVERY';movementId:string;link:DeliveryLink});
export type StockValueRegister={version:1;revision:number;records:StockValueRecord[]};
export type ValueExpected={profileRevision:number;stockRevision:number;valueRevision:number};
export type ValueCommand={kind:'MOVE';movement:StockCommand;cost:ReceiptProof|null}|{kind:'CHECKPOINT';id:string;articleId:string;quantityMilli:number;proof:CheckpointProof};
const fail=(s:string):never=>{throw Error(s)};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x:Record<string,unknown>,k:readonly string[])=>Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const text=(x:unknown,n:number):x is string=>typeof x==='string'&&x.length>0&&x.length<=n&&x===x.trim()&&!/[\u0000-\u001f\u007f]/.test(x);
const int=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const certainty=(x:unknown):x is ValuationCertainty=>x==='CONFIRMED'||x==='ESTIMATED';
const date=(x:unknown):x is string=>typeof x==='string'&&validDate(x);
const incoming=(k:string)=>['OPENING','IN','ADJUST_IN'].includes(k);
const safe=(x:bigint)=>{if(x<0n||x>BigInt(Number.MAX_SAFE_INTEGER))return fail('Coût hors limite sûre.');return Number(x)};
export const emptyStockValueRegister=():StockValueRegister=>({version:1,revision:0,records:[]});
function part(raw:unknown,direct:boolean):CostPart|DirectCost{
 if(!obj(raw)||!keys(raw,['id','reference','amountCents','certainty',...(direct?['category']:[])])||!text(raw.id,200)||!text(raw.reference,500)||!int(raw.amountCents)||!certainty(raw.certainty))return fail('Composante de coût invalide.');
 const base:CostPart={id:raw.id,reference:raw.reference,amountCents:raw.amountCents,certainty:raw.certainty};
 if(!direct)return base;
 if(raw.category!=='FREIGHT'&&raw.category!=='DUTY'&&raw.category!=='OTHER_DIRECT')return fail('Frais directs invalides.');
 return {...base,category:raw.category};
}
function receipt(raw:unknown):ReceiptProof{
 if(!obj(raw)||!text(raw.reason,500))return fail('Justification du coût obligatoire.');
 if(raw.kind==='UNKNOWN'&&keys(raw,['kind','reason']))return {kind:'UNKNOWN',reason:raw.reason};
 if(raw.kind!=='KNOWN'||!keys(raw,['kind','goods','direct','reason'])||!Array.isArray(raw.direct)||raw.direct.length>32)return fail('Preuve d’entrée invalide.');
 return {kind:'KNOWN',goods:part(raw.goods,false),direct:raw.direct.map(x=>part(x,true) as DirectCost),reason:raw.reason};
}
function checkpoint(raw:unknown):CheckpointProof{
 if(!obj(raw)||!keys(raw,['totalCents','certainty','reference','reason'])||!int(raw.totalCents)||!certainty(raw.certainty)||!text(raw.reference,500)||!text(raw.reason,500))return fail('Inventaire valorisé non justifié.');
 return {totalCents:raw.totalCents,certainty:raw.certainty,reference:raw.reference,reason:raw.reason};
}
/** A recorded receipt contains its actual components; totals and certainty are derived,
 * never user-editable duplicates. IDs prevent reuse of the same component ID, not proof
 * of uniqueness of the underlying external invoice. Reference is descriptive only. */
export function receiptTotals(raw:unknown){
 const p=receipt(raw);if(p.kind==='UNKNOWN')return {totalCents:null,goodsCents:null,directCents:null,certainty:'UNKNOWN' as const};
 const directCents=safe(p.direct.reduce((s,x)=>s+BigInt(x.amountCents),0n));
 const totalCents=safe(BigInt(p.goods.amountCents)+BigInt(directCents));
 const seen=new Set<string>();for(const x of [p.goods,...p.direct]){if(seen.has(x.id))return fail('Composante de coût dupliquée.');seen.add(x.id)}
 return {totalCents,goodsCents:p.goods.amountCents,directCents,certainty:[p.goods,...p.direct].some(x=>x.certainty==='ESTIMATED')?'ESTIMATED' as const:'CONFIRMED' as const};
}
export function readStockValueRegister(stockInput:unknown,raw:unknown){
 const stock=parseStock(stockInput);
 if(!obj(raw)||!keys(raw,['version','revision','records'])||raw.version!==1||!Array.isArray(raw.records)||raw.records.length>STOCK_MAX_MOVEMENTS*2||raw.revision!==raw.records.length)return fail('Registre de valorisation invalide.');
 const records:StockValueRecord[]=[],events:ValuationEvent[]=[],ids=new Set<string>(),parts=new Set<string>(),receiptRevisions=new Set<number>();
 let lastRevision=0,lastDate='';
 // Index the latest movement per article incrementally, even for interleaved articles.
 const latest=new Map<string,string>();let cursor=0;
 for(const x of raw.records){
  if(!obj(x)||!text(x.id,200)||ids.has(x.id)||!int(x.stockRevision)||x.stockRevision<1||x.stockRevision>stock.revision||x.stockRevision<lastRevision||!date(x.recordedOn)||x.recordedOn<lastDate)return fail('Preuve invalide, dupliquée ou hors ordre.');
  while(cursor<x.stockRevision){const m=stock.movements[cursor++];latest.set(m.articleId,m.date)}
  const b={id:x.id,stockRevision:x.stockRevision,recordedOn:x.recordedOn};
  if(x.kind==='RECEIPT'&&keys(x,['id','stockRevision','recordedOn','kind','movementId','proof'])&&text(x.movementId,200)){
   if(receiptRevisions.has(x.stockRevision)||lastRevision===x.stockRevision)return fail('Preuve d’entrée tardive ou dupliquée.');
   const m=stock.movements[x.stockRevision-1];if(m.id!==x.movementId||!incoming(m.kind)||x.recordedOn<m.date)return fail('Preuve incompatible avec l’entrée.');
   const proof=receipt(x.proof),totals=receiptTotals(proof);
   if(proof.kind==='KNOWN'){
    for(const p of [proof.goods,...proof.direct]){if(parts.has(p.id))return fail('Identifiant de composante de coût déjà utilisé.');parts.add(p.id)}
    if(totals.totalCents===null)return fail('Total incohérent.');
    events.push({id:b.id,stockRevision:b.stockRevision,kind:'RECEIPT',movementId:m.id,totalCents:totals.totalCents,certainty:totals.certainty,reason:proof.reason});
   }
   receiptRevisions.add(x.stockRevision);records.push({...b,kind:'RECEIPT',movementId:m.id,proof});
  }else if(x.kind==='REVERSAL'&&keys(x,['id','stockRevision','recordedOn','kind','movementId','reversesId','reason'])&&text(x.movementId,200)&&text(x.reversesId,200)&&text(x.reason,500)){
   const m=stock.movements[x.stockRevision-1];if(lastRevision===x.stockRevision||m.kind!=='REVERSAL'||m.id!==x.movementId||m.reversesId!==x.reversesId||m.reason!==x.reason||x.recordedOn<m.date)return fail('Preuve de correction incompatible.');
   records.push({...b,kind:'REVERSAL',movementId:m.id,reversesId:m.reversesId,reason:x.reason});events.push({id:b.id,stockRevision:b.stockRevision,kind:'REVERSAL',movementId:m.id,reversesId:m.reversesId,reason:x.reason});
  }else if(x.kind==='DELIVERY'&&keys(x,['id','stockRevision','recordedOn','kind','movementId','link'])&&text(x.movementId,200)){
   const m=stock.movements[x.stockRevision-1],l=x.link;if(lastRevision===x.stockRevision||m.kind!=='OUT'||m.id!==x.movementId||x.recordedOn<m.date||!obj(l)||!keys(l,['documentId','lineId','documentNumber','documentDate','designation','articleId','unit','lineQuantityMilli','quantityMilli'])||!text(l.documentId,200)||!text(l.lineId,200)||!text(l.documentNumber,200)||!date(l.documentDate)||l.documentDate>m.date||typeof l.designation!=='string'||!l.designation.trim()||l.designation.length>20000||l.articleId!==m.articleId||l.unit!==m.unit||l.quantityMilli!==m.quantityMilli||!int(l.lineQuantityMilli)||l.lineQuantityMilli< m.quantityMilli||l.lineQuantityMilli>STOCK_MAX_QUANTITY)return fail('Lien de livraison incompatible.');
   records.push({...b,kind:'DELIVERY',movementId:m.id,link:{documentId:l.documentId,lineId:l.lineId,documentNumber:l.documentNumber,documentDate:l.documentDate,designation:l.designation,articleId:m.articleId,unit:m.unit,lineQuantityMilli:l.lineQuantityMilli,quantityMilli:m.quantityMilli}});
  }else if(x.kind==='CHECKPOINT'&&keys(x,['id','stockRevision','recordedOn','kind','articleId','quantityMilli','proof'])&&text(x.articleId,200)&&int(x.quantityMilli)&&x.quantityMilli<=STOCK_MAX_QUANTITY){
   const last=latest.get(x.articleId);if(!last||x.recordedOn<last)return fail('Inventaire avant le dernier mouvement.');
   const proof=checkpoint(x.proof);records.push({...b,kind:'CHECKPOINT',articleId:x.articleId,quantityMilli:x.quantityMilli,proof});
   events.push({id:b.id,stockRevision:b.stockRevision,kind:'CHECKPOINT',articleId:x.articleId,quantityMilli:x.quantityMilli,totalCents:proof.totalCents,certainty:proof.certainty,reason:proof.reason});
  }else return fail('Événement de valorisation invalide.');
  ids.add(b.id);lastRevision=b.stockRevision;lastDate=b.recordedOn;
 }
 const valuation=replayValuation(stock,{version:1,revision:events.length,events});
 const register:StockValueRegister={version:1,revision:records.length,records};
 return {stock,register,valuation};
}
/** B is a pure proposal, not storage. C must write both ledgers under one transaction and
 * prohibit legacy quantity-only writers. No late receipt evidence or automatic document link. */
export function proposeStockValue(profileInput:unknown,stockInput:unknown,registerInput:unknown,expected:ValueExpected,command:ValueCommand,catalog:readonly CatalogItem[],today:string){
 const profile=parseBusinessProfile(profileInput),current=readStockValueRegister(stockInput,registerInput);
 validateBusinessStock(profile,current.stock,catalog);
 if(!obj(expected)||!keys(expected,['profileRevision','stockRevision','valueRevision'])||profile.revision!==expected.profileRevision||current.stock.revision!==expected.stockRevision||current.register.revision!==expected.valueRevision)return fail('Stock, profil ou valorisation modifié : actualisez.');
 if(!profile.stockEnabled||!date(today)||!obj(command))return fail('Stock désactivé ou commande invalide.');
 let stock:StockLedger=current.stock,record:StockValueRecord|undefined;
 if(command.kind==='MOVE'&&keys(command,['kind','movement','cost'])){
  const m=command.movement;if(!obj(m))return fail('Mouvement invalide.');
  stock=applyProfiledStockCommand(profile,expected.profileRevision,stock,expected.stockRevision,m,catalog,today);
  const saved=stock.movements.at(-1)!;
  if(incoming(saved.kind)){
   const proof=receipt(command.cost);
   record={id:saved.id,stockRevision:stock.revision,recordedOn:today,kind:'RECEIPT',movementId:saved.id,proof};
  }else if(command.cost!==null)return fail('Une sortie ou correction utilise le coût historique, pas un prix saisi.');
  else if(saved.kind==='REVERSAL')record={id:saved.id,stockRevision:stock.revision,recordedOn:today,kind:'REVERSAL',movementId:saved.id,reversesId:saved.reversesId,reason:saved.reason};
 }else if(command.kind==='CHECKPOINT'&&keys(command,['kind','id','articleId','quantityMilli','proof'])){
  if(classificationOf(profile,command.articleId)!=='PRODUCT_TRACKED')return fail('Produit suivi obligatoire.');
  record={id:command.id,stockRevision:stock.revision,recordedOn:today,kind:'CHECKPOINT',articleId:command.articleId,quantityMilli:command.quantityMilli,proof:checkpoint(command.proof)};
 }else return fail('Commande de valorisation invalide.');
 const records=record?[...current.register.records,record]:current.register.records;
 return readStockValueRegister(stock,{version:1,revision:records.length,records});
}
