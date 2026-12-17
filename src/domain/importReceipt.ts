import {importCost} from './importCost.ts';
import {classificationOf} from './businessProfile.ts';
import type {BusinessProfile} from './businessProfile.ts';
import {stockBalances,stockQuantity} from './stock.ts';
import {proposeStockValue} from './stockValueCommands.ts';
import type {StockLedger} from './stock.ts';
import type {StockValueRegister} from './stockValueCommands.ts';
import type {CatalogItem} from './types.ts';

export type ImportLine = {id:string;quantity:string;unitPrice:string};
export type ImportReceipt = {kind:'IMPORT_RECEIPT';reference:string;fees:string;lines:ImportLine[]};
export const IMPORT_LINE_LIMIT=12;

export function reviewImport(command:ImportReceipt){
 const reference=command.reference.trim().toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9._/-]{0,59}$/.test(reference))throw Error('Référence achat obligatoire (lettres, chiffres, point, tiret ou barre).');
 if(!Array.isArray(command.lines)||command.lines.length>IMPORT_LINE_LIMIT||command.lines.some(l=>!l.id)||new Set(command.lines.map(l=>l.id)).size!==command.lines.length)throw Error('Sélectionnez des articles distincts.');
 const costs=importCost(command.lines,command.fees);
 if(BigInt(costs.totalMinor)>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Coût hors limite sûre.');
 return {reference,costs};
}

export function proposeImportReceipt(profile:BusinessProfile,stock:StockLedger,register:StockValueRegister,command:ImportReceipt,catalog:readonly CatalogItem[],today:string){
 const {reference,costs}=reviewImport(command);
 const prefix='pes-import:'+reference+':';
 if(stock.movements.some(m=>m.id.startsWith(prefix)))throw Error('Cette référence achat a déjà été réceptionnée.');
 const balances=new Set(stockBalances(stock).map(b=>b.articleId));
 const reason='Achat import '+reference;
 let next={stock,register};
 for(const [index,line] of command.lines.entries()){
  if(!catalog.some(x=>x.id===line.id)||classificationOf(profile,line.id)!=='PRODUCT_TRACKED')throw Error('Seul un produit explicitement suivi peut être réceptionné.');
  const cost=costs.items[index],id=prefix+(index+1);
  const planned=proposeStockValue(profile,next.stock,next.register,{
   profileRevision:profile.revision,stockRevision:next.stock.revision,valueRevision:next.register.revision,
  },{
   kind:'MOVE',movement:{id,articleId:line.id,date:today,kind:balances.has(line.id)?'IN':'OPENING',quantityMilli:stockQuantity(line.quantity),reason},
   cost:{kind:'KNOWN',reason,goods:{id:id+':goods',reference,amountCents:Number(cost.goodsMinor),certainty:'CONFIRMED'},
    direct:BigInt(cost.feesMinor)===0n?[]:[{id:id+':fees',reference,amountCents:Number(cost.feesMinor),certainty:'CONFIRMED',category:'OTHER_DIRECT'}]},
  },catalog,today);
  next={stock:planned.stock,register:planned.register};
 }
 return next;
}
