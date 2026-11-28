import type {CatalogItem} from './types.ts';
import {applyStockCommand,parseStock,stockBalances} from './stock.ts';
import type {StockLedger,StockCommand} from './stock.ts';
export const ACTIVITIES=['CRAFT','SERVICES','TRADE','MIXED','OTHER'] as const;
export const ITEM_TYPES=['SERVICE','PRODUCT_UNTRACKED','PRODUCT_TRACKED'] as const;
export type Activity=typeof ACTIVITIES[number];
export type ItemType=typeof ITEM_TYPES[number];
export type Classification=ItemType|'UNKNOWN';
export type ItemClassification={articleId:string;kind:ItemType};
export type BusinessProfile={version:1;revision:number;activity:Activity|null;activityDetail:string;stockEnabled:boolean;classifications:ItemClassification[]};
export type BusinessCommand={kind:'CONFIGURE';activity:Activity;activityDetail:string;stockEnabled:boolean}|{kind:'CLASSIFY';articleId:string;itemType:ItemType};
const fail=(s:string):never=>{throw Error(s)};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const validId=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=200&&x===x.trim()&&!/[\u0000-\u001f\u007f]/.test(x);
export const emptyBusinessProfile=():BusinessProfile=>({version:1,revision:0,activity:null,activityDetail:'',stockEnabled:false,classifications:[]});
export function parseBusinessProfile(raw:unknown):BusinessProfile{
 if(!obj(raw)||raw.version!==1||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||raw.revision<0||!(raw.activity===null||ACTIVITIES.includes(raw.activity as Activity))||typeof raw.activityDetail!=='string'||raw.activityDetail.length>200||typeof raw.stockEnabled!=='boolean'||!Array.isArray(raw.classifications)||raw.classifications.length>50000)return fail('Profil métier invalide.');
 if(raw.activity===null&&(raw.activityDetail!==''||raw.stockEnabled||raw.classifications.length||raw.revision!==0))return fail('Profil non configuré incohérent.');
 if(raw.activity==='OTHER'&&!raw.activityDetail.trim())return fail('Précisez votre activité.');
 if(raw.activity!==null&&raw.revision<1)return fail('Révision du profil invalide.');
 const seen=new Set<string>(),classifications:ItemClassification[]=[];
 for(const c of raw.classifications){if(!obj(c)||!validId(c.articleId)||!ITEM_TYPES.includes(c.kind as ItemType)||seen.has(c.articleId))return fail('Classification invalide ou dupliquée.');seen.add(c.articleId);classifications.push({articleId:c.articleId,kind:c.kind as ItemType})}
 classifications.sort((a,b)=>a.articleId<b.articleId?-1:a.articleId>b.articleId?1:0);
 return{version:1,revision:raw.revision,activity:raw.activity as Activity|null,activityDetail:raw.activityDetail,stockEnabled:raw.stockEnabled,classifications}
}
export function storedBusinessProfile(raw:unknown):BusinessProfile{return raw===undefined?emptyBusinessProfile():parseBusinessProfile(raw)}
export function classificationOf(profile:BusinessProfile,articleId:string):Classification{return profile.classifications.find(c=>c.articleId===articleId)?.kind??'UNKNOWN'}
/** History survives disabling stock. No existing movement can lose its tracked classification or unit. */
export function validateBusinessStock(profileInput:unknown,stockInput:unknown,catalog:readonly CatalogItem[]):void{
 const profile=parseBusinessProfile(profileInput),balances=stockBalances(stockInput),ids=new Map<string,CatalogItem[]>();
 for(const item of catalog){const matches=ids.get(item.id)??[];matches.push(item);ids.set(item.id,matches)}
 const classifications=new Map(profile.classifications.map(c=>[c.articleId,c.kind]));
 for(const c of profile.classifications){if(ids.get(c.articleId)?.length!==1)return fail('Classification liée à une fiche absente ou ambiguë.')}
 for(const b of balances){if(classifications.get(b.articleId)!=='PRODUCT_TRACKED'||ids.get(b.articleId)?.length!==1||ids.get(b.articleId)![0].unit!==b.unit)return fail('Historique de stock incompatible avec la classification ou l’unité.')}
}
/** Only explicit commands change the business profile. No label-based classification. */
export function applyBusinessCommand(input:unknown,expectedRevision:number,command:BusinessCommand,stock:unknown,catalog:readonly CatalogItem[]):BusinessProfile{
 const current=parseBusinessProfile(input);validateBusinessStock(current,stock,catalog);
 if(expectedRevision!==current.revision||current.revision===Number.MAX_SAFE_INTEGER)return fail('Profil métier modifié : actualisez.');
 if(command.kind==='CONFIGURE'){
  if(!ACTIVITIES.includes(command.activity)||typeof command.activityDetail!=='string'||command.activityDetail.length>200||typeof command.stockEnabled!=='boolean')return fail('Configuration invalide.');
  return parseBusinessProfile({...current,revision:current.revision+1,activity:command.activity,activityDetail:command.activityDetail.trim(),stockEnabled:command.stockEnabled})
 }
 if(command.kind!=='CLASSIFY'||current.activity===null||!validId(command.articleId)||!ITEM_TYPES.includes(command.itemType)||catalog.filter(c=>c.id===command.articleId).length!==1)return fail('Classification invalide : configurez l’activité et sélectionnez la fiche.');
 const next=parseBusinessProfile({...current,revision:current.revision+1,classifications:[...current.classifications.filter(c=>c.articleId!==command.articleId),{articleId:command.articleId,kind:command.itemType}]});
 validateBusinessStock(next,stock,catalog);return next
}
export function stockModuleVisible(input:unknown):boolean{return parseBusinessProfile(input).stockEnabled}
export function eligibleStockItems(input:unknown,catalog:readonly CatalogItem[]):CatalogItem[]{
 const profile=parseBusinessProfile(input);if(!profile.stockEnabled)return[];
 const tracked=new Set(profile.classifications.filter(c=>c.kind==='PRODUCT_TRACKED').map(c=>c.articleId));
 const counts=new Map<string,number>();for(const c of catalog)counts.set(c.id,(counts.get(c.id)??0)+1);
 return catalog.filter(c=>tracked.has(c.id)&&counts.get(c.id)===1).map(c=>({...c}))
}
/** This is the only domain gateway D3 may call for writes, with both revisions checked inside one transaction. */
export function applyProfiledStockCommand(profileInput:unknown,expectedProfileRevision:number,stockInput:unknown,expectedStockRevision:number,command:StockCommand,catalog:readonly CatalogItem[],today:string):StockLedger{
 const profile=parseBusinessProfile(profileInput),stock=parseStock(stockInput);if(profile.revision!==expectedProfileRevision)return fail('Profil métier modifié : actualisez.');
 validateBusinessStock(profile,stock,catalog);
 if(!profile.stockEnabled)return fail('Gestion de stock désactivée.');
 if(classificationOf(profile,command.articleId)!=='PRODUCT_TRACKED')return fail('Seul un produit explicitement suivi peut générer un mouvement.');
 return applyStockCommand(stock,expectedStockRevision,command,catalog,today)
}
